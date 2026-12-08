/**
 * Registro de un ingreso presencial (T092; FR-008, FR-010 a FR-012, FR-017, FR-019). Un solo
 * formulario para que el operador lo llene en menos de un minuto: tipo (del catálogo o fuera de
 * él), datos del administrado con el aviso de finalidad ARRIBA, correo opcional y documentos
 * digitalizados. La fecha y la hora de recepción las pone el sistema: no se piden. Un trámite con
 * costo sin voucher se recibe igual y queda como "Recibido sin voucher" (FR-012).
 */
import { useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { guardarArchivo } from '../../api/archivos';
import { ErrorApi } from '../../api/cliente';
import {
  apiPublico,
  NOMBRES_DE_CLASE_DOCUMENTO,
  type AdjuntoTemporal,
  type ClaseDocumento,
  type RegistroConClave,
  type TipoTramitePublico,
} from '../../api/publico';
import { apiRecepcion, type RegistroPresencial as Cuerpo } from '../../api/recepcion';
import Cabecera from '../../componentes/Cabecera';
import { nuevaClave } from '../../componentes/clave-idempotencia';
import DatosAdministrado from '../../componentes/DatosAdministrado';
import {
  DATOS_VACIOS,
  validarDatos,
  type DatosFormulario,
} from '../../componentes/datos-administrado';
import SubidaAdjuntos from '../../componentes/SubidaAdjuntos';
import VistaCargo from '../../componentes/VistaCargo';
import { textoCosto } from '../tramites/texto-costo';

const FUERA = 'fuera';
const MENSAJE_SIN_VOUCHER =
  'Este trámite tiene costo y no se adjuntó el voucher: se registrará como «Recibido sin voucher». No impide el registro.';

function mensajeDe(error: unknown): string {
  if (error instanceof ErrorApi) {
    if (error.status === 400 && error.problema.errores?.length) {
      return error.problema.errores.map((e) => e.mensaje).join(' ');
    }
    return error.message;
  }
  return 'No se pudo registrar el ingreso. Intente nuevamente.';
}

export default function RegistroPresencial() {
  const [tipos, setTipos] = useState<TipoTramitePublico[] | null>(null);
  const [fallo, setFallo] = useState(false);
  const [seleccion, setSeleccion] = useState('');
  const [clase, setClase] = useState<ClaseDocumento | ''>('');
  const [asunto, setAsunto] = useState('');
  const [datos, setDatos] = useState<DatosFormulario>(DATOS_VACIOS);
  const [correo, setCorreo] = useState('');
  const [adjuntos, setAdjuntos] = useState<AdjuntoTemporal[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const [errores, setErrores] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [registro, setRegistro] = useState<RegistroConClave | null>(null);
  const [errorDeCargo, setErrorDeCargo] = useState<string | null>(null);
  // Un doble clic llega antes de que React pinte `enviando`: la guarda es síncrona.
  const envioEnCurso = useRef(false);
  const claveIdempotencia = useRef(nuevaClave());

  useEffect(() => {
    let vigente = true;
    apiPublico
      .tipos()
      .then((t) => vigente && setTipos(t))
      .catch(() => vigente && setFallo(true));
    return () => {
      vigente = false;
    };
  }, []);

  const tipo = useMemo(() => tipos?.find((t) => t.id === seleccion), [tipos, seleccion]);
  const esFuera = seleccion === FUERA;
  const conVoucher = tipo !== undefined && !tipo.gratuito;
  const hayVoucher = adjuntos.some((a) => a.clase === 'VOUCHER');

  function validar(): string[] {
    const e: string[] = [];
    if (!tipo && !esFuera) e.push('Elija un tipo de trámite.');
    if (esFuera) {
      if (!clase) e.push('Indique la clase de documento.');
      if (asunto.trim().length < 3 || asunto.trim().length > 300) {
        e.push('El asunto debe tener entre 3 y 300 caracteres.');
      }
    }
    e.push(...validarDatos(datos));
    if (correo.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo.trim())) {
      e.push('El correo no es válido.');
    }
    if (!adjuntos.some((a) => a.clase !== 'VOUCHER')) {
      e.push('Adjunte al menos un documento digitalizado.');
    }
    return e;
  }

  async function registrar(evento: SyntheticEvent) {
    evento.preventDefault();
    if (envioEnCurso.current || subiendo) return;
    const e = validar();
    setErrores(e);
    if (e.length > 0) return;
    envioEnCurso.current = true;
    setEnviando(true);
    const cuerpo: Cuerpo = {
      ingreso: esFuera
        ? { claseDocumento: clase as ClaseDocumento, asunto: asunto.trim() }
        : { tipoTramiteId: seleccion },
      administrado: {
        tipoDocumento: datos.tipoDocumento,
        numeroDocumento: datos.numeroDocumento.trim(),
        nombres: datos.nombres.trim(),
        apellidos: datos.apellidos.trim(),
        ...(correo.trim() ? { correo: correo.trim() } : {}),
        ...(datos.telefono.trim() ? { telefono: datos.telefono.trim() } : {}),
        ...(datos.esEntidad
          ? { entidad: { razonSocial: datos.razonSocial.trim(), ruc: datos.ruc.trim() } }
          : {}),
        aceptaTratamientoDatos: true,
      },
      adjuntos: adjuntos.map((a) => a.id),
    };
    try {
      setRegistro(await apiRecepcion.registrar(claveIdempotencia.current, cuerpo));
    } catch (error) {
      setErrores([mensajeDe(error)]);
      envioEnCurso.current = false;
      setEnviando(false);
    }
  }

  function otroIngreso() {
    setRegistro(null);
    setSeleccion('');
    setClase('');
    setAsunto('');
    setDatos(DATOS_VACIOS);
    setCorreo('');
    setAdjuntos([]);
    setErrores([]);
    setErrorDeCargo(null);
    setEnviando(false);
    envioEnCurso.current = false;
    claveIdempotencia.current = nuevaClave();
  }

  async function reimprimir(cargo: RegistroConClave) {
    setErrorDeCargo(null);
    try {
      guardarArchivo(
        await apiRecepcion.reimprimirCargo(cargo.id),
        `cargo-${cargo.codigo}-reimpresion.pdf`,
      );
    } catch (error) {
      setErrorDeCargo(mensajeDe(error));
    }
  }

  return (
    <div className="pagina">
      <div className="sin-imprimir">
        <Cabecera />
      </div>
      <main className="contenido portal">
        {registro ? (
          <>
            <h1>Ingreso registrado</h1>
            <VistaCargo
              cargo={registro}
              claveConsulta={registro.claveConsulta}
              paraPersonal
              descargar={apiRecepcion.cargoConClave}
            >
              <button
                type="button"
                className="secundario"
                onClick={() => void reimprimir(registro)}
              >
                Reimprimir sin clave (PDF)
              </button>
            </VistaCargo>
            {errorDeCargo && (
              <p className="error" role="alert">
                {errorDeCargo}
              </p>
            )}
            <div className="acciones sin-imprimir">
              <button type="button" onClick={otroIngreso}>
                Registrar otro ingreso
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={(e) => void registrar(e)} noValidate>
            <h1>Registrar un ingreso presencial</h1>
            <p className="ayuda">
              La fecha y la hora de recepción las registra el sistema; no se pueden indicar ni
              cambiar.
            </p>
            {fallo && (
              <p className="error" role="alert">
                No se pudo cargar el catálogo. Recargue la página.
              </p>
            )}
            <section>
              <h2>Qué se recibe</h2>
              <label htmlFor="tipo-tramite">Tipo de trámite</label>
              <select
                id="tipo-tramite"
                value={seleccion}
                onChange={(e) => setSeleccion(e.target.value)}
              >
                <option value="">Seleccione…</option>
                {tipos?.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre}
                  </option>
                ))}
                <option value={FUERA}>Documento fuera del catálogo</option>
              </select>
              {tipo && (
                <p className="ayuda">
                  Costo: {textoCosto(tipo)} · Plazo de atención: {tipo.plazoDiasHabiles} días
                  hábiles
                </p>
              )}
              {esFuera && (
                <>
                  <label htmlFor="clase-documento">Clase de documento</label>
                  <select
                    id="clase-documento"
                    value={clase}
                    onChange={(e) => setClase(e.target.value as ClaseDocumento | '')}
                  >
                    <option value="">Seleccione…</option>
                    {(Object.keys(NOMBRES_DE_CLASE_DOCUMENTO) as ClaseDocumento[]).map((c) => (
                      <option key={c} value={c}>
                        {NOMBRES_DE_CLASE_DOCUMENTO[c]}
                      </option>
                    ))}
                  </select>
                  <label htmlFor="asunto">Asunto</label>
                  <input
                    id="asunto"
                    maxLength={300}
                    value={asunto}
                    onChange={(e) => setAsunto(e.target.value)}
                  />
                </>
              )}
            </section>
            <section>
              <h2>Datos del administrado</h2>
              <DatosAdministrado valor={datos} onCambio={setDatos} permiteEntidad={esFuera} />
              <label htmlFor="correo">Correo electrónico (opcional)</label>
              <input
                id="correo"
                type="email"
                autoComplete="off"
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
              />
              <p className="ayuda">
                Si lo indica, el cargo con la clave se le envía por correo. No se verifica.
              </p>
            </section>
            <section>
              <h2>Documentos</h2>
              <SubidaAdjuntos
                personal
                subirArchivo={apiRecepcion.subirAdjunto}
                conVoucher={conVoucher}
                adjuntos={adjuntos}
                onCambio={setAdjuntos}
                onSubiendo={setSubiendo}
              />
              {conVoucher && !hayVoucher && (
                <p className="aviso" role="status">
                  {MENSAJE_SIN_VOUCHER}
                </p>
              )}
            </section>
            {errores.length > 0 && (
              <div className="error" role="alert">
                {errores.map((e, i) => (
                  <p key={i}>{e}</p>
                ))}
              </div>
            )}
            {subiendo && (
              <p className="ayuda" role="status">
                Espere a que termine la subida de los archivos para registrar.
              </p>
            )}
            <div className="acciones">
              <button type="submit" disabled={enviando || subiendo}>
                Registrar ingreso
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
