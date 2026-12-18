type Son = 'window' | 'songios';

let contexte: AudioContext | undefined;
let lecture: AudioBufferSourceNode | undefined;
let notification: AudioBuffer | undefined;
let sequence = 0;

// Activer le son pendant le geste utilisateur, avant la réponse de connexion.
export function activerAudio() {
  try {
    contexte ??= new AudioContext();
    if (contexte.state === 'suspended') void contexte.resume().catch(() => {});
  } catch {
    // L'application reste utilisable sans périphérique audio.
  }
}

export async function jouerSon(son: Son) {
  const audio = contexte;
  if (!audio) return;
  const numero = ++sequence;
  try {
    let piste = son === 'songios' ? notification : undefined;
    if (!piste) {
      const fichier = await fetch('/sotulub/' + son + '.mp3');
      if (!fichier.ok) return;
      piste = await audio.decodeAudioData(await fichier.arrayBuffer());
    }
    if (numero !== sequence || audio.state !== 'running') return;
    if (son === 'songios') notification = piste;
    lecture?.stop();
    const source = audio.createBufferSource();
    source.buffer = piste;
    source.connect(audio.destination);
    source.onended = () => { if (lecture === source) lecture = undefined; };
    lecture = source;
    source.start();
  } catch {
    // Une erreur de lecture ne doit pas interrompre la session.
  }
}

export function arreterAudio() {
  sequence++;
  lecture?.stop();
  lecture = undefined;
  notification = undefined;
  void contexte?.close().catch(() => {});
  contexte = undefined;
}
