'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export function OnboardingClient({
  initialTargetRoles,
  existingItemCount,
}: {
  initialTargetRoles: string[];
  existingItemCount: number;
}) {
  const router = useRouter();
  const [roles] = useState(initialTargetRoles);
  return (
    <div className="max-w-[920px] space-y-6">
      <h1 className="text-2xl font-bold">Build Your Master Career Vault</h1>
      <Card>
        <CardHeader>
          <CardTitle>Target Roles ({roles.join(', ') || 'Backend SWE'}) · {existingItemCount} items</CardTitle>
        </CardHeader>
        <CardContent>
          <Button onClick={() => router.push('/vault')}>Open Vault</Button>
        </CardContent>
      </Card>
    </div>
  );
}
