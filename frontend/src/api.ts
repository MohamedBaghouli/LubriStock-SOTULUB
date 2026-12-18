// Single access point to the REST API.
const CLE = 'lub_token';
export const jeton = {
  lire: () => sessionStorage.getItem(CLE),
  ecrire: (t: string) => sessionStorage.setItem(CLE, t),
  effacer: () => sessionStorage.removeItem(CLE),
};

export async function api<T = unknown>(chemin: string, methode = 'GET', corps?: unknown): Promise<T> {
  const t = jeton.lire();
  const r = await fetch(`/api${chemin}`, {
    method: methode,
    headers: { ...(corps ? { 'Content-Type': 'application/json' } : {}), ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    if (data?.code === 'MOT_DE_PASSE_A_CHANGER') location.reload();
    if (r.status === 401 && t && t === jeton.lire()) { jeton.effacer(); location.reload(); }
    throw new Error(data?.message ?? `Erreur ${r.status}`);
  }
  if (methode !== 'GET' && !chemin.startsWith('/auth/')) {
    window.dispatchEvent(new Event('notifications-modifiees'));
  }
  return data as T;
}
