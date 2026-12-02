// Se carga antes que cualquier módulo de prueba: jsdom no expone TextEncoder ni TextDecoder,
// que react-router usa al cargarse.
import { TextDecoder, TextEncoder } from 'node:util';

Object.assign(globalThis, { TextEncoder, TextDecoder });
