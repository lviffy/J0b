import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db, emailAliases } from '@placementos/db';
import { InboundEmailPayloadSchema } from '@placementos/shared';
import { enqueueEmailIngest } from '@/lib/queues';
import { runInlineEmailIngest } from '@/lib/inline-workers';

function extractAliasToken(toField: string): string | null {
  const match = toField.match(/track\+([a-zA-Z0-9_-]+)@/i);
  return match?.[1] ?? null;
}

function extractDomain(fromField: string): string {
  const match = fromField.match(/@([a-zA-Z0-9.-]+)/);
  return (match?.[1] ?? 'unknown.local').toLowerCase();
}

export async function POST(request: Request) {
  const expectedSecret =
    process.env.INBOUND_WEBHOOK_SECRET ?? 'dev-inbound-webhook-secret';
  const providedSecret = request.headers.get('x-webhook-secret');

  if (providedSecret !== expectedSecret) {
    return NextResponse.json({ error: 'Invalid webhook secret' }, { status: 401 });
  }

  const json = await request.json().catch(() => null);
  const parsed = InboundEmailPayloadSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid email payload' }, { status: 400 });
  }

  const aliasToken = extractAliasToken(parsed.data.to);
  if (!aliasToken) {
    return NextResponse.json({ error: 'Missing track+<token> alias' }, { status: 400 });
  }

  const [alias] = await db
    .select()
    .from(emailAliases)
    .where(eq(emailAliases.aliasToken, aliasToken))
    .limit(1);

  if (!alias || !alias.isActive) {
    return NextResponse.json({ error: 'Alias not found or inactive' }, { status: 404 });
  }

  await db
    .update(emailAliases)
    .set({ lastReceivedAt: new Date() })
    .where(eq(emailAliases.id, alias.id));

  const senderDomain = extractDomain(parsed.data.from);
  const payload = {
    userId: alias.userId,
    senderDomain,
    subject: parsed.data.subject,
    textBody: parsed.data.textBody,
    receivedAt: parsed.data.receivedAt ?? new Date().toISOString(),
  };

  const enq = await enqueueEmailIngest(payload);
  if (!enq.hasWorker) {
    await runInlineEmailIngest(payload);
  }

  return NextResponse.json({ accepted: true }, { status: 202 });
}
