import { formatDateTime } from '../../domain/events/time.js';
import { formatMoney } from '../../domain/money.js';
import type { User } from '../../services/identity.js';
import { escapeHtml, page } from '../layout.js';
import { statusLabel } from '../event-labels.js';
import { managementSections, type ManagementContext } from './sections.js';

/** The whole management page; features use it to answer their own actions. */
export async function renderManagementPage(
  ctx: ManagementContext & { user: User },
  options: { checkinResult?: string } = {},
): Promise<string> {
  const { event, user } = ctx;
  const sections: string[] = [];
  for (const section of managementSections) {
    sections.push(await section({ ...ctx, checkinResult: options.checkinResult }));
  }

  const result = options.checkinResult
    ? `<p data-testid="checkin-result">${escapeHtml(options.checkinResult)}</p>`
    : '';
  const body = `<p><a href="/organizer">Meus eventos</a></p>
<dl>
<dt>Situação</dt><dd data-field="status">${statusLabel(event.status)}</dd>
<dt>Início</dt><dd>${formatDateTime(event.startsAt)}</dd>
<dt>Local</dt><dd>${escapeHtml(event.location)}</dd>
<dt>Lotação</dt><dd>${event.capacity}</dd>
<dt>Preço</dt><dd>${formatMoney(event.priceCents)}</dd>
</dl>
${result}
${sections.filter(Boolean).join('\n')}`;
  return page(event.name, body, user);
}
