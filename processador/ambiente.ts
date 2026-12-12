/** Variáveis de ambiente obrigatórias: falha cedo e com o nome. */
export function amb(nome: string): string {
  const v = process.env[nome];
  if (!v) throw new Error(`Falta a variável ${nome}.`);
  return v;
}
