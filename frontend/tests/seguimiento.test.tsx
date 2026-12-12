// T070 y T071 — Consulta de seguimiento del administrado (005, historia 3; FR-012 a FR-019): estado,
// área actual, recorrido, respuestas y descarga; el error de credenciales y el de bloqueo son
// distintos, sin hora; y la clave NO se escribe en la URL, en `localStorage`, en `sessionStorage` ni en
// las cookies.
import { jest } from '@jest/globals';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { ErrorApi } from '../src/api/cliente';
import { apiConsulta, type SeguimientoPublico } from '../src/api/consulta';
import Seguimiento from '../src/paginas/publico/Seguimiento';

const CLAVE = 'ABCD-1234-EFGH';
const seguimiento: SeguimientoPublico = {
  codigo: 'EXP-2026-000001',
  estado: 'RESPONDIDO',
  estadoTexto: 'Respondido',
  areaActual: 'Secretaría Académica',
  tipoTramite: 'Constancia de estudios',
  recibidoEn: '2026-12-02T10:00:00.000-05:00',
  recorrido: [
    {
      en: '2026-12-02T10:00:00.000-05:00',
      area: 'Mesa de Partes',
      texto: 'Recibido en Mesa de Partes',
    },
    {
      en: '2026-12-03T10:00:00.000-05:00',
      area: 'Secretaría Académica',
      texto: 'Enviado a Secretaría Académica',
    },
    { en: '2026-12-05T10:00:00.000-05:00', area: 'Secretaría Académica', texto: 'Respondido' },
  ],
  respuestas: [
    {
      id: 'r1',
      area: 'Secretaría Académica',
      en: '2026-12-05T10:00:00.000-05:00',
      texto: 'Su constancia está lista.',
      documentos: [
        { id: 'd1', nombre: 'constancia.pdf', tipoMime: 'application/pdf', tamanoBytes: 2048 },
      ],
    },
  ],
};

const espias = {
  consultar: jest.spyOn(apiConsulta, 'consultar'),
  descargar: jest.spyOn(apiConsulta, 'descargarDocumento'),
};
beforeEach(() => {
  for (const e of Object.values(espias)) e.mockReset();
  espias.consultar.mockResolvedValue(seguimiento);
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

async function consultar(codigo = 'EXP-2026-000001', clave = CLAVE) {
  await userEvent.type(screen.getByLabelText('Código del expediente'), codigo);
  await userEvent.type(screen.getByLabelText('Clave de consulta'), clave);
  await userEvent.click(screen.getByRole('button', { name: 'Consultar' }));
}

describe('Seguimiento', () => {
  test('muestra el estado, el área actual, el recorrido y las respuestas', async () => {
    montar();
    await consultar();
    const estado = await screen.findByRole('region', { name: 'Estado del trámite' });
    expect(estado).toHaveTextContent('Respondido');
    expect(estado).toHaveTextContent('Secretaría Académica');
    expect(screen.getByText('Constancia de estudios')).toBeInTheDocument();
    const recorrido = screen.getByRole('region', { name: 'Recorrido' });
    expect(recorrido).toHaveTextContent('Recibido en Mesa de Partes');
    expect(recorrido).toHaveTextContent('Enviado a Secretaría Académica');
    expect(screen.getByText('Su constancia está lista.')).toBeInTheDocument();
    expect(espias.consultar).toHaveBeenCalledWith({ codigo: 'EXP-2026-000001', clave: CLAVE });
  });

  test('descarga un documento con el código y la clave en el cuerpo', async () => {
    URL.createObjectURL = jest.fn(() => 'blob:x');
    URL.revokeObjectURL = jest.fn();
    espias.descargar.mockResolvedValue(new Blob(['%PDF']));
    montar();
    await consultar();
    await userEvent.click(await screen.findByRole('button', { name: 'Descargar constancia.pdf' }));
    await waitFor(() => expect(espias.descargar).toHaveBeenCalled());
    expect(espias.descargar).toHaveBeenCalledWith('d1', {
      codigo: 'EXP-2026-000001',
      clave: CLAVE,
    });
  });

  test('«el código o la clave no son correctos» es el mismo mensaje para cualquier fallo de credenciales', async () => {
    espias.consultar.mockRejectedValue(
      new ErrorApi(401, { status: 401, codigo: 'CONSULTA_NO_AUTORIZADA', detail: 'x' }),
    );
    montar();
    await consultar('EXP-2026-999999', 'ZZZZ-9999-ZZZZ');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El código o la clave no son correctos.',
    );
  });

  test('el bloqueo dice «más tarde», sin hora ni cuenta regresiva, y es distinto del de clave incorrecta', async () => {
    espias.consultar.mockRejectedValue(
      new ErrorApi(429, { status: 429, codigo: 'CONSULTA_BLOQUEADA', detail: 'x' }),
    );
    montar();
    await consultar();
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Vuelva a intentarlo más tarde.');
    expect(alerta.textContent).not.toMatch(/\d/);
    expect(alerta).not.toHaveTextContent('no son correctos');
  });

  test('la clave no se escribe en la URL, en localStorage, en sessionStorage ni en las cookies', async () => {
    montar();
    await consultar();
    await screen.findByText('Su constancia está lista.');
    const sinGuiones = CLAVE.replaceAll('-', '');
    for (const donde of [
      window.location.href,
      document.cookie,
      JSON.stringify({ ...localStorage }),
      JSON.stringify({ ...sessionStorage }),
    ]) {
      expect(donde).not.toContain(CLAVE);
      expect(donde).not.toContain(sinGuiones);
    }
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  test('el campo de la clave es de tipo contraseña, sin autocompletado, y se vacía tras consultar', async () => {
    montar();
    const clave = screen.getByLabelText('Clave de consulta');
    expect(clave).toHaveAttribute('type', 'password');
    expect(clave).toHaveAttribute('autocomplete', 'off');
    await consultar();
    await screen.findByText('Su constancia está lista.');
    await userEvent.click(screen.getByRole('button', { name: 'Nueva consulta' }));
    expect(screen.getByLabelText('Clave de consulta')).toHaveValue('');
    expect(screen.getByLabelText('Código del expediente')).toHaveValue('');
  });

  test('sin respuestas lo dice', async () => {
    espias.consultar.mockResolvedValue({
      ...seguimiento,
      estado: 'EN_TRAMITE',
      estadoTexto: 'En trámite',
      respuestas: [],
    });
    montar();
    await consultar();
    expect(await screen.findByText('Aún no hay respuestas.')).toBeInTheDocument();
  });
});
