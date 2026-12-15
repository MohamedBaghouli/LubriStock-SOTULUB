"""Rupture du disponible en fin de journée, dans une fenêtre de 30 jours."""
from dataclasses import dataclass
from datetime import datetime, timezone
import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support
from sklearn.tree import DecisionTreeClassifier

NOMS = ["Autonomie (jours)", "Couverture après livraisons (jours)",
        "Première livraison (jours)", "Jours de sortie sur 30"]
CLASSES = ["Faible", "Moyen", "Élevé"]


def classe(jour):
    return 2 if jour <= 7 else 1 if jour <= 30 else 0


def variables(lignes):
    df = pd.DataFrame(lignes)
    return pd.DataFrame({
        NOMS[0]: 30 * df.libre / df.net,
        NOMS[1]: 30 * (df.libre + df.attendu) / df.net,
        NOMS[2]: df.arrivee,
        NOMS[3]: df.frequence
    })


def exemples():
    # 24 périodes, 80 scénarios indépendants par période. La cible provient du
    # solde futur simulé, jamais d'un seuil appliqué à la variable d'entrée.
    rng = np.random.default_rng(42)
    lignes = []
    for periode in range(24):
        for _ in range(80):
            debit = rng.uniform(0.5, 30)
            probabilite = rng.uniform(.06, .95)
            def demande():
                active = rng.random(30) < probabilite
                return active * rng.gamma(3, debit / (3 * probabilite), 30)
            passe = demande()
            if not passe.any():
                continue
            libre = rng.uniform(0.2, 62) * debit
            attendu = rng.uniform(5, 55) * debit if rng.random() < .45 else 0
            arrivee = int(rng.integers(1, 31)) if attendu else 31
            futur = demande() * rng.uniform(.75, 1.25)
            reel = arrivee + int(rng.integers(0, 5))
            if reel <= 30:
                futur[reel - 1] -= attendu
            rupture = np.flatnonzero(futur.cumsum() >= libre)
            lignes.append(dict(periode=periode, libre=libre, attendu=attendu,
                               arrivee=arrivee, net=float(passe.sum()),
                               frequence=int(np.count_nonzero(passe)),
                               cible=classe(int(rupture[0])+1 if rupture.size else 31)))
    return lignes


def evaluer(y, predictions):
    p, r, f, _ = precision_recall_fscore_support(
        y, predictions, labels=[0, 1, 2], average="macro", zero_division=0)
    return dict(exactitude=accuracy_score(y, predictions), precision=p, rappel=r, f1=f,
                matrice=confusion_matrix(y, predictions, labels=[0, 1, 2]).tolist())


@dataclass
class Modele:
    arbre: DecisionTreeClassifier
    rapport: dict

    def noeud(self, i):
        t = self.arbre.tree_
        base = dict(id=int(i), effectif=int(t.n_node_samples[i]))
        if t.children_left[i] == -1:
            return dict(**base, risque=int(self.arbre.classes_[np.argmax(t.value[i][0])]))
        return dict(**base, variable=NOMS[t.feature[i]], seuil=float(t.threshold[i]))

    def dessiner(self, i=0):
        n = self.noeud(i)
        if "variable" in n:
            n.update(oui=self.dessiner(self.arbre.tree_.children_left[i]),
                     non=self.dessiner(self.arbre.tree_.children_right[i]))
        return n

    def predire(self, lignes):
        if not lignes:
            return []
        x = variables(lignes)
        chemins = self.arbre.decision_path(x)
        resultat = []
        for j, risque in enumerate(self.arbre.predict(x)):
            indices = chemins.indices[chemins.indptr[j]:chemins.indptr[j+1]]
            etapes = []
            for i in indices[:-1]:
                n = self.noeud(i)
                valeur = float(x.iloc[j][n["variable"]])
                etapes.append(dict(**n, valeur=valeur, oui=bool(np.float32(valeur) <= n["seuil"])))
            resultat.append(dict(risque=int(risque), chemin=etapes))
        return resultat


def entrainer(historique, date=None):
    # La séparation précède tout apprentissage. Jamais de mélange entre
    # observations du dépôt et scénarios de démonstration.
    def repartir(rows):
        return ([r for r in rows if r["periode"] < 18],
                [r for r in rows if r["periode"] >= 18])

    train, test = repartir(historique)
    suffisant = (len(train) >= 120 and len(test) >= 30
                  and all(sum(r["cible"] == k for r in train) >= 10 for k in range(3)))
    if not suffisant:
        train, test = repartir(exemples())
    arbre = DecisionTreeClassifier(max_depth=4, min_samples_leaf=10, random_state=42)
    arbre.fit(variables(train), [r["cible"] for r in train])
    x = variables(test)
    y = [r["cible"] for r in test]
    simple = [classe(np.ceil(v)) for v in x[NOMS[0]]]
    rapport = dict(source="depot" if suffisant else "simulation", historique=len(historique),
                   date=date or datetime.now(timezone.utc).isoformat(),
                   apprentissage=len(train), test=len(test), profondeur=arbre.get_depth(),
                   mesures=evaluer(y, arbre.predict(x)), reference=evaluer(y, simple))
    return Modele(arbre, rapport)
