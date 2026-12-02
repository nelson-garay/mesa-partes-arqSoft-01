// T074 — Componente AlertaIntegridad (FR-029, H2-E6): muestra la secuencia afectada, o el motivo
// si la verificación terminó en ERROR, y permite marcar la alerta como revisada.
import { jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../src/api/cliente';
import { apiHistorial, type AlertaIntegridad } from '../src/api/historial';
import AvisoAlertas from '../src/componentes/AlertaIntegridad';

const alterada: AlertaIntegridad = {
  id: '0193a5c2-0000-7000-8000-0000000000b1',
  verificacionId: '0193a5c2-0000-7000-8000-0000000000c1',
  creadaEn: '2026-12-02T07:00:00.000Z',
  estado: 'ALTERADA',
  primeraSecuenciaAfectada: 42,
  hallazgos: ['HUELLA_INVALIDA'],
};

const conError: AlertaIntegridad = {
  id: '0193a5c2-0000-7000-8000-0000000000b2',
  verificacionId: '0193a5c2-0000-7000-8000-0000000000c2',
  creadaEn: '2026-12-02T08:00:00.000Z',
  estado: 'ERROR',
  primeraSecuenciaAfectada: null,
  hallazgos: ['SIN_ANCLA'],
};

const revisar = jest.spyOn(apiHistorial, 'revisarAlerta');
beforeEach(() => revisar.mockReset());
afterAll(() => revisar.mockRestore());

test('sin alertas no muestra nada', () => {
  const { container } = render(<AvisoAlertas alertas={[]} alRevisar={jest.fn<() => void>()} />);
  expect(container).toBeEmptyDOMElement();
});

test('una alteración indica el punto del historial afectado', () => {
  render(<AvisoAlertas alertas={[alterada]} alRevisar={jest.fn<() => void>()} />);
  const aviso = screen.getByRole('alert');
  expect(aviso).toHaveTextContent('Se detectó una alteración del historial');
  expect(aviso).toHaveTextContent('a partir del evento N.º 42');
  expect(aviso).toHaveTextContent('La huella de un evento no coincide con su contenido');
});

test('una verificación con error indica el motivo', () => {
  render(<AvisoAlertas alertas={[conError]} alRevisar={jest.fn<() => void>()} />);
  const aviso = screen.getByRole('alert');
  expect(aviso).toHaveTextContent('No se pudo confirmar la integridad del historial');
  expect(aviso).toHaveTextContent('Falta el registro externo de control');
});

test('una verificación que no pudo completarse lo dice, aunque no haya hallazgos', () => {
  render(
    <AvisoAlertas alertas={[{ ...conError, hallazgos: [] }]} alRevisar={jest.fn<() => void>()} />,
  );
  expect(screen.getByRole('alert')).toHaveTextContent('La verificación no pudo completarse');
});

test('marcarla como revisada llama a la API y avisa para recargar las alertas', async () => {
  revisar.mockResolvedValue(undefined);
  const alRevisar = jest.fn<() => Promise<void>>().mockResolvedValue(undefined);
  render(<AvisoAlertas alertas={[alterada, conError]} alRevisar={alRevisar} />);

  const botones = screen.getAllByRole('button', { name: 'Marcar como revisada' });
  expect(botones).toHaveLength(2);
  await userEvent.click(botones[1]!);

  expect(revisar).toHaveBeenCalledWith(conError.id);
  expect(alRevisar).toHaveBeenCalled();
});

test('si la revisión falla, muestra el error y no la da por revisada', async () => {
  revisar.mockRejectedValue(new ErrorApi(403, { status: 403, detail: 'Su rol no lo permite.' }));
  const alRevisar = jest.fn<() => Promise<void>>();
  render(<AvisoAlertas alertas={[alterada]} alRevisar={alRevisar} />);
  await userEvent.click(screen.getByRole('button', { name: 'Marcar como revisada' }));
  expect(await screen.findByText('Su rol no lo permite.')).toBeInTheDocument();
  expect(alRevisar).not.toHaveBeenCalled();
});
