'use client';

import { createLibrary, defineComponent, Renderer } from '@openuidev/react-lang';
import { z } from 'zod/v4';
import { AlertTriangle, CheckCircle2, Info, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';

const MetricBar = defineComponent({
  name: 'MetricBar',
  props: z.object({
    label: z.string(),
    score: z.number(),
    detail: z.string().optional(),
  }),
  description: 'A horizontal progress meter backed by shadcn Progress.',
  component: ({ props, bindSource }) => (
    <div {...bindSource?.()} className="space-y-1.5">
      <div className="flex items-center justify-between text-[13px]">
        <span className="font-medium text-[var(--ink-secondary)]" {...bindSource?.('label')}>
          {props.label}
        </span>
        <span
          className="font-mono-code font-semibold text-[var(--accent)] tabular-nums"
          {...bindSource?.('score')}
        >
          {props.score}%
        </span>
      </div>
      <Progress value={props.score} />
      {props.detail && (
        <div className="text-[12px] text-[var(--ink-muted)]" {...bindSource?.('detail')}>
          {props.detail}
        </div>
      )}
    </div>
  ),
});

const InsightCallout = defineComponent({
  name: 'InsightCallout',
  props: z.object({
    tone: z.enum(['cobalt', 'verified', 'warning']),
    title: z.string(),
    summary: z.string(),
    tags: z.array(z.string()).optional(),
  }),
  description: 'Grounded operational callout backed by shadcn Badge.',
  component: ({ props, bindSource }) => {
    const toneStyles =
      props.tone === 'verified'
        ? 'bg-[var(--verified-soft)] text-[var(--ink-primary)]'
        : props.tone === 'warning'
          ? 'bg-[var(--warning-soft)] text-[var(--ink-primary)]'
          : 'bg-[var(--accent-soft)] text-[var(--ink-primary)]';
    const Icon =
      props.tone === 'verified'
        ? CheckCircle2
        : props.tone === 'warning'
          ? AlertTriangle
          : Info;
    const iconColor =
      props.tone === 'verified'
        ? 'text-[var(--verified)]'
        : props.tone === 'warning'
          ? 'text-[var(--warning)]'
          : 'text-[var(--accent)]';

    return (
      <div
        {...bindSource?.()}
        className={`rounded-md p-3.5 space-y-2 ${toneStyles}`}
      >
        <div className="flex items-center gap-2">
          <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
          <span className="text-[13.5px] font-semibold" {...bindSource?.('title')}>
            {props.title}
          </span>
        </div>
        <p className="text-[12.5px] text-[var(--ink-secondary)] leading-relaxed m-0" {...bindSource?.('summary')}>
          {props.summary}
        </p>
        {props.tags && props.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {props.tags.map((tag) => (
              <Badge
                key={tag}
                variant={
                  props.tone === 'verified'
                    ? 'verified'
                    : props.tone === 'warning'
                      ? 'warning'
                      : 'default'
                }
              >
                {tag}
              </Badge>
            ))}
          </div>
        )}
      </div>
    );
  },
});

const BriefCard = defineComponent({
  name: 'BriefCard',
  props: z.object({
    heading: z.string(),
    children: z.array(z.union([MetricBar.ref, InsightCallout.ref])),
    subtitle: z.string().optional(),
  }),
  description: 'OpenUI container card composed of shadcn Card primitives.',
  component: ({ props, renderNode, bindSource }) => (
    <Card {...bindSource?.()}>
      <CardHeader className="bg-[var(--bg-canvas)]/70">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-[15px]">
            <Sparkles className="w-4 h-4 text-[var(--accent)]" />
            <span {...bindSource?.('heading')}>{props.heading}</span>
          </CardTitle>
          <Badge variant="default">OpenUI Live</Badge>
        </div>
        {props.subtitle && (
          <p className="text-[12.5px] text-[var(--ink-secondary)] m-0" {...bindSource?.('subtitle')}>
            {props.subtitle}
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-3.5">{renderNode(props.children)}</CardContent>
    </Card>
  ),
});

export const placementBriefLibrary = createLibrary({
  root: 'BriefCard',
  components: [BriefCard, MetricBar, InsightCallout],
});

export function PlacementBriefRenderer({
  program,
  code,
}: {
  program?: string;
  code?: string;
}) {
  return <Renderer response={program ?? code ?? ''} library={placementBriefLibrary} />;
}
