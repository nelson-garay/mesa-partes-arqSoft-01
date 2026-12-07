/**
 * Asistente para presentar un trámite sin cuenta (FR-003 a FR-007, FR-011, FR-019; research D6,
 * D8, D12): tipo → datos → verificación del correo → adjuntos → revisión → cargo. Todo el estado
 * (datos, correo, archivos subidos) vive aquí: un error en un paso no hace perder los anteriores.
 * El token de envío y la clave solo están en memoria. La Idempotency-Key es una por formulario.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import {
  apiPublico,
  NOMBRES_DE_CLASE_DOCUMENTO,
  type AdjuntoTemporal,
  type ClaseDocumento,
  type PresentacionVirtual,
  type TipoTramitePublico,
} from '../../api/publico';
import DatosAdministrado from '../../componentes/DatosAdministrado';
import {
  DATOS_VACIOS,
  validarDatos,
  type DatosFormulario,
} from '../../componentes/datos-administrado';
import MarcoPortal from '../../componentes/MarcoPortal';
import { TEXTO_VERIFICACION_VENCIDA } from '../../componentes/motivos-archivo';
import SubidaAdjuntos from '../../componentes/SubidaAdjuntos';
import VerificacionCorreo from '../../componentes/VerificacionCorreo';
import { textoCosto } from './texto-costo';
import { guardarCargo } from './memoria';

type Paso = 1 | 2 | 3 | 4 | 5;
const OTRO = 'otro';

function nuevaClave(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function mensajeDeEnvio(error: unknown): { texto: string; volverA?: Paso } {
  if (error instanceof ErrorApi) {
    const { problema } = error;
    if (error.status === 401) return { texto: TEXTO_VERIFICACION_VENCIDA, volverA: 3 };
    if (error.status === 422 && problema.codigo === 'VOUCHER_OBLIGATORIO') {
      return { texto: error.message, volverA: 4 };
    }
    if (error.status === 409 && problema.codigo === 'TIPO_NO_OFRECIBLE') {
      return { texto: 'Este trámite ya no se ofrece. Elija otro tipo de trámite.', volverA: 1 };
    }
    if (error.status === 409 && problema.codigo === 'ADJUNTO_NO_DISPONIBLE') {
      return { texto: error.message, volverA: 4 };
    }
    if (error.status === 400 && problema.errores?.length) {
      return { texto: problema.errores.map((e) => e.mensaje).join(' ') };
    }
    if ([409, 413, 422, 429, 0].includes(error.status)) return { texto: error.message };
  }
  return { texto: 'No se pudo presentar el trámite. Intente nuevamente.' };
}

export default function Presentar() {
  const navegar = useNavigate();
  const [parametros] = useSearchParams();
  const tipoInicial = parametros.get('tipo') ?? '';

  const [tipos, setTipos] = useState<TipoTramitePublico[] | null>(null);
  const [fallo, setFallo] = useState(false);
  const [seleccion, setSeleccion] = useState(tipoInicial);
  const [clase, setClase] = useState<ClaseDocumento | ''>('');
  const [asunto, setAsunto] = useState('');
  const [datos, setDatos] = useState<DatosFormulario>(DATOS_VACIOS);
  const [correo, setCorreo] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [adjuntos, setAdjuntos] = useState<AdjuntoTemporal[]>([]);
  const [pasoElegido, setPaso] = useState<Paso | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [errores, setErrores] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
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

  // Con un tipo del catálogo ya elegido en el enlace se empieza por los datos.
  const paso: Paso | null =
    pasoElegido ?? (tipos ? (tipos.some((t) => t.id === tipoInicial) ? 2 : 1) : null);

  const tipo = useMemo(() => tipos?.find((t) => t.id === seleccion), [tipos, seleccion]);
  const esOtro = seleccion === OTRO;
  const conVoucher = tipo !== undefined && !tipo.gratuito;

  const ir = (p: Paso) => {
    setErrores([]);
    setPaso(p);
  };

  function continuarDesdeTipo() {
    const e: string[] = [];
    if (!tipo && !esOtro) e.push('Elija un tipo de trámite.');
    if (esOtro) {
      if (!clase) e.push('Indique la clase de documento.');
      if (asunto.trim().length < 3 || asunto.trim().length > 300) {
        e.push('El asunto debe tener entre 3 y 300 caracteres.');
      }
    }
    if (e.length > 0) setErrores(e);
    else ir(2);
  }

  function continuarDesdeDatos() {
    const e = validarDatos(datos);
    if (e.length > 0) setErrores(e);
    else ir(3);
  }

  function continuarDesdeAdjuntos() {
    const e: string[] = [];
    if (!adjuntos.some((a) => a.clase !== 'VOUCHER')) {
      e.push('Adjunte al menos un documento (su solicitud).');
    }
    if (conVoucher && !adjuntos.some((a) => a.clase === 'VOUCHER')) {
      e.push('Este trámite tiene costo: adjunte el voucher de pago para poder enviarlo.');
    }
    if (e.length > 0) setErrores(e);
    else ir(5);
  }

  async function enviar() {
    if (envioEnCurso.current || !token) return;
    envioEnCurso.current = true;
    setEnviando(true);
    setErrores([]);
    const cuerpo: PresentacionVirtual = {
      ingreso: esOtro
        ? { claseDocumento: clase as ClaseDocumento, asunto: asunto.trim() }
        : { tipoTramiteId: seleccion },
      administrado: {
        tipoDocumento: datos.tipoDocumento,
        numeroDocumento: datos.numeroDocumento.trim(),
        nombres: datos.nombres.trim(),
        apellidos: datos.apellidos.trim(),
        ...(datos.telefono.trim() ? { telefono: datos.telefono.trim() } : {}),
        ...(datos.esEntidad
          ? { entidad: { razonSocial: datos.razonSocial.trim(), ruc: datos.ruc.trim() } }
          : {}),
        aceptaTratamientoDatos: true,
      },
      adjuntos: adjuntos.map((a) => a.id),
    };
    try {
      const cargo = await apiPublico.presentar(token, claveIdempotencia.current, cuerpo);
      // Un reenvío con la misma clave devuelve el cargo sin la clave de consulta (ya se entregó).
      guardarCargo({ ...cargo, claveConsulta: cargo.claveConsulta ?? '' });
      void navegar('/tramites/cargo', { replace: true });
    } catch (e) {
      const { texto, volverA } = mensajeDeEnvio(e);
      if (volverA === 3) setToken(null);
      setErrores([texto]);
      if (volverA) setPaso(volverA);
      envioEnCurso.current = false;
      setEnviando(false);
    }
  }

  return (
    <MarcoPortal>
      <h1>Presentar un trámite</h1>
      {fallo && (
        <p className="error" role="alert">
          No se pudo cargar el catálogo. Recargue la página.
        </p>
      )}
      {!tipos && !fallo && <p role="status">Cargando…</p>}

      {paso === 1 && tipos && (
        <section>
          <h2>1. Tipo de trámite</h2>
          <label htmlFor="tipo-tramite">Tipo de trámite</label>
          <select
            id="tipo-tramite"
            value={seleccion}
            onChange={(e) => setSeleccion(e.target.value)}
          >
            <option value="">Seleccione…</option>
            {tipos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre}
              </option>
            ))}
            <option value={OTRO}>Otro documento (fuera del catálogo)</option>
          </select>
          {tipo && (
            <p className="ayuda">
              Costo: {textoCosto(tipo)} · Plazo de atención: {tipo.plazoDiasHabiles} días hábiles
            </p>
          )}
          {esOtro && (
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
          <div className="acciones">
            <button type="button" onClick={continuarDesdeTipo}>
              Continuar
            </button>
          </div>
        </section>
      )}

      {paso === 2 && (
        <section>
          <h2>2. Sus datos</h2>
          <DatosAdministrado valor={datos} onCambio={setDatos} permiteEntidad={esOtro} />
          <div className="acciones">
            <button type="button" className="secundario" onClick={() => ir(1)}>
              Atrás
            </button>
            <button type="button" onClick={continuarDesdeDatos}>
              Continuar
            </button>
          </div>
        </section>
      )}

      {paso === 3 && (
        <section>
          <h2>3. Verifique su correo</h2>
          <p className="ayuda">
            Le enviaremos un código de 6 dígitos. Allí recibirá también el cargo de su trámite.
          </p>
          <VerificacionCorreo
            correo={correo}
            onCorreo={setCorreo}
            onVerificado={(c, t) => {
              setCorreo(c);
              setToken(t);
              ir(4);
            }}
          />
          <div className="acciones">
            <button type="button" className="secundario" onClick={() => ir(2)}>
              Atrás
            </button>
          </div>
        </section>
      )}

      {paso === 4 && token && (
        <section>
          <h2>4. Adjunte sus documentos</h2>
          <SubidaAdjuntos
            token={token}
            conVoucher={conVoucher}
            adjuntos={adjuntos}
            onCambio={setAdjuntos}
            onSubiendo={setSubiendo}
          />
          {subiendo && (
            <p className="ayuda" role="status">
              Espere a que termine la subida de sus archivos para continuar.
            </p>
          )}
          <div className="acciones">
            <button type="button" className="secundario" onClick={() => ir(3)}>
              Atrás
            </button>
            <button type="button" disabled={subiendo} onClick={continuarDesdeAdjuntos}>
              Continuar
            </button>
          </div>
        </section>
      )}

      {paso === 5 && (
        <section>
          <h2>5. Revise y envíe</h2>
          <dl className="cargo">
            <dt>Trámite</dt>
            <dd>
              {tipo
                ? tipo.nombre
                : `${clase ? NOMBRES_DE_CLASE_DOCUMENTO[clase] : ''}: ${asunto.trim()}`}
            </dd>
            <dt>Presentado por</dt>
            <dd>
              {datos.nombres.trim()} {datos.apellidos.trim()} ({datos.tipoDocumento}{' '}
              {datos.numeroDocumento.trim()})
              {datos.esEntidad && ` · ${datos.razonSocial.trim()} (RUC ${datos.ruc.trim()})`}
            </dd>
            <dt>Correo verificado</dt>
            <dd>{correo}</dd>
            <dt>Archivos</dt>
            <dd>
              <ul>
                {adjuntos.map((a) => (
                  <li key={a.id}>{a.nombre}</li>
                ))}
              </ul>
            </dd>
          </dl>
          <div className="acciones">
            <button type="button" className="secundario" disabled={enviando} onClick={() => ir(4)}>
              Atrás
            </button>
            <button type="button" disabled={enviando} onClick={() => void enviar()}>
              Enviar trámite
            </button>
          </div>
        </section>
      )}

      {errores.length > 0 && (
        <div className="error" role="alert">
          {errores.map((e, i) => (
            <p key={i}>{e}</p>
          ))}
        </div>
      )}
    </MarcoPortal>
  );
}
