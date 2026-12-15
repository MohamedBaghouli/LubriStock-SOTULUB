function requis(nom: string): string {
  const v = process.env[nom];
  if (!v) throw new Error(`Variable d'environnement manquante : ${nom}`);
  return v;
}
const jwtSecret = requis('JWT_SECRET');
if (jwtSecret.length < 32) throw new Error('JWT_SECRET doit contenir au moins 32 caractères');
export const config = { jwtSecret, port: Number(process.env.PORT ?? 4000) };
