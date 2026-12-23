import { formatMoney } from '../../domain/money.js';
import type { ManagementSection } from '../../web/management/sections.js';
import { getDashboard } from './query.js';

/** The six indicators, recomputed on every load. The query filters by owner again. */
export const dashboardSection: ManagementSection = async ({ event, pool }) => {
  const dashboard = await getDashboard(pool, event.id, event.ownerId);
  if (!dashboard) return '';
  return `<dl data-testid="dashboard">
<dt>Confirmados</dt><dd data-metric="confirmed">${dashboard.confirmed}</dd>
<dt>Pendentes</dt><dd data-metric="pending">${dashboard.pending}</dd>
<dt>Check-ins</dt><dd data-metric="checkins">${dashboard.checkins}</dd>
<dt>Vagas disponíveis</dt><dd data-metric="available">${dashboard.available}</dd>
<dt>Receita</dt><dd data-metric="revenue">${formatMoney(dashboard.revenueCents)}</dd>
<dt>Estornados</dt><dd data-metric="refunded">${dashboard.refunded}</dd>
</dl>`;
};
