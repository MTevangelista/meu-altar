// Testes das funções puras de src/, sem ferramenta a mais: o Node tira os tipos e este arquivo ensina o atalho
// "@/" (o mesmo do tsconfig) e os imports sem extensão. Rodar com: npm test
import { register } from 'node:module';

register('./resolve.mjs', import.meta.url);
