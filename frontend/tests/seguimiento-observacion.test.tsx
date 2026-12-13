// T073 — Consulta con observación (004, historia 2; FR-015, FR-016, FR-017; C3, C6): la observación
// vigente se muestra como aviso destacado (motivo y fecha) con el formulario de subsanación; el
// recorrido y el estado no cambian; sin observación no aparece nada de esto; y la clave vive solo en
// el estado de React (ni URL, ni localStorage, ni sessionStorage, ni cookies). `seguimiento.test.tsx`
// no se edita.
import { jest } from '@jest/globals';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { apiConsulta, type SeguimientoPublico } from '../src/api/consulta';
import Seguimiento from '../src/paginas/publico/Seguimiento';

const CLAVE = 'ABCD1234EFGH';
const DOC1 = '0193a5c2-0000-7000-8000-0000000000d1';

const base: SeguimientoPublico = {
  codigo: 'EXP-2026-000001',
  estado: 'EN_TRAMITE',
  estadoTexto: 'En trámite',
  areaActual: 'Secretaría Académica',
  tipoTramite: 'Constancia de estudios',
  recibidoEn: '2026-12-02T10:00:00.000-05:00',
  recorrido: [
    {
      en: '2026-12-02T10:00:00.000-05:00',
      area: 'Mesa de Partes',
      texto: 'Recibido en Mesa de Partes',
    },
  ],
  respuestas: [],
};
const observado: SeguimientoPublico = {
  ...base,
  observacion: {
    desde: '2026-12-14T10:00:00.000-05:00',
    motivo: 'Falta la copia del DNI.',
    documentos: [
      {
        id: DOC1,
        nombre: 'solicitud.pdf',
        clase: 'SOLICITUD',
        presentadoEn: '2026-12-10T10:00:00.000-05:00',
      },
    ],
  },
};

const espias = {
  consultar: jest.spyOn(apiConsulta, 'consultar'),
  subsanar: jest.spyOn(apiConsulta, 'subsanar'),
};
beforeEach(() => {
  for (const e of Object.values(espias)) e.mockReset();
  espias.consultar.mockResolvedValue(observado);
  localStorage.clear();
  sessionStorage.clear();
});
afterAll(() => {
  for (const e of Object.values(espias)) e.mockRestore();
});

const montar = () =>
  render(
    <MemoryRouter initialEntries={['/seguimiento']}>
      <Seguimiento />
    </MemoryRouter>,
  );

async function consultar() {
  await userEvent.type(screen.getByLabelText('Código del expediente'), 'EXP-2026-000001');
  await userEvent.type(screen.getByLabelText('Clave de consulta'), CLAVE);
  await userEvent.click(screen.getByRole('button', { name: 'Consultar' }));
}

describe('Seguimiento con observación', () => {
  test('muestra el aviso destacado con el motivo y la fecha, y el formulario', async () => {
    montar();
    await consultar();
    const aviso = await screen.findByRole('region', { name: 'Observación de su trámite' });
    expect(aviso).toHaveTextContent('Su trámite tiene una observación');
    expect(aviso).toHaveTextContent('Falta la copia del DNI.');
    expect(aviso).toHaveTextContent(/14\/12\/2026|14\/12\/26/);
    expect(screen.getByRole('region', { name: 'Subsanar la observación' })).toBeInTheDocument();
    expect(screen.getByLabelText(/archivos a presentar/i)).toBeInTheDocument();
  });

  test('el estado y el recorrido no cambian: no hay estado «Observado» ni pasos nuevos', async () => {
    montar();
    await consultar();
    await screen.findByRole('region', { name: 'Observación de su trámite' });
    expect(screen.getByRole('region', { name: 'Estado del trámite' })).toHaveTextContent(
      'En trámite',
    );
    const recorrido = screen.getByRole('region', { name: 'Recorrido' });
    expect(within(recorrido).getAllByRole('listitem')).toHaveLength(1);
    expect(recorrido).not.toHaveTextContent(/observ|subsan/i);
  });

  test('sin observación no hay aviso ni formulario', async () => {
    espias.consultar.mockResolvedValue(base);
    montar();
    await consultar();
    await screen.findByRole('region', { name: 'Estado del trámite' });
    expect(screen.queryByText(/observación/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/archivos a presentar/i)).not.toBeInTheDocument();
  });

  test('subsana con las credenciales de la consulta, confirma y vuelve a consultar', async () => {
    espias.subsanar.mockResolvedValue({
      codigo: 'EXP-2026-000001',
      recibidaEn: '2026-12-14T11:00:00.000-05:00',
      documentos: [{ nombre: 'dni.pdf', accion: 'AGREGA' }],
    });
    montar();
    await consultar();
    await screen.findByRole('region', { name: 'Observación de su trámite' });
    // Tras subsanar, la consulta ya no trae la observación: se ve el cierre.
    espias.consultar.mockResolvedValue(base);
    await userEvent.upload(
      screen.getByLabelText(/archivos a presentar/i),
      new File(['%PDF-1.7'], 'dni.pdf', { type: 'application/pdf' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Enviar subsanación' }));
    await waitFor(() => expect(espias.subsanar).toHaveBeenCalledTimes(1));
    const [credenciales, declaraciones, archivos] = espias.subsanar.mock.calls[0]!;
    expect(credenciales).toEqual({ codigo: 'EXP-2026-000001', clave: CLAVE });
    expect(declaraciones).toEqual([{ accion: 'AGREGA' }]);
    expect(archivos.map((a) => a.name)).toEqual(['dni.pdf']);
    expect(await screen.findByText(/su subsanación fue recibida/i)).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.queryByRole('region', { name: 'Observación de su trámite' }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.queryByLabelText(/archivos a presentar/i)).not.toBeInTheDocument();
    expect(espias.consultar).toHaveBeenCalledTimes(2);
  });

  test('la clave no se escribe en la URL, en localStorage, en sessionStorage ni en las cookies', async () => {
    montar();
    await consultar();
    await screen.findByRole('region', { name: 'Subsanar la observación' });
    for (const donde of [
      window.location.href,
      document.cookie,
      JSON.stringify({ ...localStorage }),
      JSON.stringify({ ...sessionStorage }),
    ]) {
      expect(donde).not.toContain(CLAVE);
    }
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  test('«Nueva consulta» descarta el formulario y las credenciales', async () => {
    montar();
    await consultar();
    await screen.findByRole('region', { name: 'Subsanar la observación' });
    await userEvent.click(screen.getByRole('button', { name: 'Nueva consulta' }));
    expect(
      screen.queryByRole('region', { name: 'Subsanar la observación' }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText('Clave de consulta')).toHaveValue('');
  });
});
