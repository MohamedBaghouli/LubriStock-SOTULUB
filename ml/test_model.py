import unittest
from model import classe, entrainer, exemples


class TestModele(unittest.TestCase):
    def test_limites(self):
        self.assertEqual([classe(j) for j in (1, 7, 8, 30, 31)], [2, 2, 1, 1, 0])

    def test_source_et_separation(self):
        historique = exemples()
        modele = entrainer(historique)
        self.assertEqual(modele.rapport["source"], "depot")
        self.assertEqual(modele.rapport["test"], sum(x["periode"] >= 18 for x in historique))
        for ligne in historique:
            if ligne["periode"] >= 18:
                ligne["cible"] = 1
        self.assertEqual(entrainer(historique).dessiner(), modele.dessiner())
        self.assertEqual(entrainer(historique[:25]).rapport["source"], "simulation")

    def test_explication_et_unites(self):
        modele = entrainer([])
        jeu = [dict(libre=5*k, net=150*k, attendu=20*k, arrivee=3, frequence=20) for k in (1, 10)]
        a, b = modele.predire(jeu)
        self.assertEqual(a, b)
        n = modele.dessiner()
        for etape in a["chemin"]:
            self.assertEqual(n["variable"], etape["variable"])
            n = n["oui" if etape["oui"] else "non"]
        self.assertEqual(n["risque"], a["risque"])
        self.assertEqual(modele.predire([]), [])
