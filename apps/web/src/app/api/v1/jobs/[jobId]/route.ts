import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db, onboardingUploads, tailoredResumes } from '@placementos/db';
import { getSessionUser } from '@/lib/auth';

export async function GET(
  _request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { jobId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) {
    return NextResponse.json({ error: 'Invalid job ID' }, { status: 400 });
  }

  const [tailor] = await db
    .select()
    .from(tailoredResumes)
    .where(and(eq(tailoredResumes.id, jobId), eq(tailoredResumes.userId, user.id)))
    .limit(1);

  if (tailor) {
    return NextResponse.json({
      kind: 'resume.tailor',
      status: tailor.jobStatus,
      resultId: tailor.id,
      atsKeywordScore: tailor.atsKeywordScore,
      error: tailor.errorMessage,
    });
  }

  const [upload] = await db
    .select()
    .from(onboardingUploads)
    .where(and(eq(onboardingUploads.id, jobId), eq(onboardingUploads.userId, user.id)))
    .limit(1);

  if (upload) {
    return NextResponse.json({
      kind: 'resume.parse',
      status: upload.status,
      resultId: upload.id,
      parsedDraft: upload.parsedDraft,
      error: upload.errorMessage,
    });
  }

  return NextResponse.json({ error: 'Job not found' }, { status: 404 });
}
