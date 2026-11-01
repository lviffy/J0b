import { ensureDemoPasswordAccount, auth } from '@/lib/auth';
import { seedSampleData } from '@placementos/db/seed';

export async function POST(request: Request) {
  const demoEmail = 'riya@placementos.app';
  const demoPassword = 'PlacementOS_Demo_2026!';

  await seedSampleData();
  await ensureDemoPasswordAccount(demoEmail, demoPassword);

  const response = await auth.api.signInEmail({
    body: {
      email: demoEmail,
      password: demoPassword,
    },
    headers: request.headers,
    asResponse: true,
  });

  return response;
}
