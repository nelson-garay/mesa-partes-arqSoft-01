/** Puerto NombresDeAreas del consumidor (T055): incluye las áreas desactivadas. */
export interface NombresDeAreas {
  nombres(ids: string[]): Promise<Map<string, string>>;
}
