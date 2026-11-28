/**
 * Canonical technical skill dictionary, alias normalizer, and deterministic
 * numeric/skill extractors shared by the JD parser, Skill Gap Engine, and
 * anti-hallucination verifier.
 */

export interface SkillDefinition {
  canonical: string;
  category:
    | 'language'
    | 'backend'
    | 'frontend'
    | 'database'
    | 'cloud_devops'
    | 'ai_data'
    | 'testing_perf';
  aliases: readonly string[];
}

export const SKILL_DEFINITIONS: readonly SkillDefinition[] = [
  // Languages
  { canonical: 'TypeScript', category: 'language', aliases: ['typescript', 'ts'] },
  { canonical: 'JavaScript', category: 'language', aliases: ['javascript', 'js', 'es6', 'ecmascript'] },
  { canonical: 'Python', category: 'language', aliases: ['python', 'py', 'python3'] },
  { canonical: 'Go', category: 'language', aliases: ['golang', 'go'] },
  { canonical: 'Rust', category: 'language', aliases: ['rust', 'rustlang'] },
  { canonical: 'Java', category: 'language', aliases: ['java', 'jdk'] },
  { canonical: 'C++', category: 'language', aliases: ['c++', 'cpp'] },
  { canonical: 'SQL', category: 'language', aliases: ['sql', 'pl/sql', 't-sql'] },

  // Backend & APIs
  { canonical: 'Node.js', category: 'backend', aliases: ['node.js', 'nodejs', 'node'] },
  { canonical: 'Express', category: 'backend', aliases: ['express', 'express.js', 'expressjs'] },
  { canonical: 'FastAPI', category: 'backend', aliases: ['fastapi'] },
  { canonical: 'Django', category: 'backend', aliases: ['django'] },
  { canonical: 'Spring Boot', category: 'backend', aliases: ['spring boot', 'springboot'] },
  { canonical: 'GraphQL', category: 'backend', aliases: ['graphql', 'gql'] },
  { canonical: 'gRPC', category: 'backend', aliases: ['grpc', 'protobuf'] },
  { canonical: 'REST APIs', category: 'backend', aliases: ['rest api', 'rest apis', 'restful'] },
  { canonical: 'BullMQ', category: 'backend', aliases: ['bullmq'] },
  { canonical: 'Kafka', category: 'backend', aliases: ['kafka', 'apache kafka'] },
  { canonical: 'RabbitMQ', category: 'backend', aliases: ['rabbitmq'] },
  { canonical: 'WebSockets', category: 'backend', aliases: ['websocket', 'websockets', 'socket.io'] },

  // Frontend
  { canonical: 'React', category: 'frontend', aliases: ['react', 'react.js', 'reactjs'] },
  { canonical: 'Next.js', category: 'frontend', aliases: ['next.js', 'nextjs'] },
  { canonical: 'Vue.js', category: 'frontend', aliases: ['vue', 'vue.js', 'vuejs'] },
  { canonical: 'React Native', category: 'frontend', aliases: ['react native'] },
  { canonical: 'Solidity', category: 'language', aliases: ['solidity'] },
  { canonical: 'Tailwind CSS', category: 'frontend', aliases: ['tailwind', 'tailwind css', 'tailwindcss'] },
  { canonical: 'HTML/CSS', category: 'frontend', aliases: ['html5', 'css3'] },
  { canonical: 'Redux', category: 'frontend', aliases: ['redux', 'redux toolkit'] },
  { canonical: 'Chrome Extensions', category: 'frontend', aliases: ['chrome extension', 'chrome extensions', 'manifest v3', 'wxt'] },

  // Databases & Caching
  { canonical: 'PostgreSQL', category: 'database', aliases: ['postgresql', 'postgres', 'psql'] },
  { canonical: 'pgvector', category: 'database', aliases: ['pgvector', 'vector search', 'hnsw'] },
  { canonical: 'Redis', category: 'database', aliases: ['redis', 'upstash'] },
  { canonical: 'MySQL', category: 'database', aliases: ['mysql'] },
  { canonical: 'MongoDB', category: 'database', aliases: ['mongodb', 'mongo'] },
  { canonical: 'Drizzle ORM', category: 'database', aliases: ['drizzle', 'drizzle orm'] },
  { canonical: 'Prisma', category: 'database', aliases: ['prisma'] },
  { canonical: 'Elasticsearch', category: 'database', aliases: ['elasticsearch', 'opensearch'] },

  // Cloud / DevOps / Infra
  { canonical: 'Docker', category: 'cloud_devops', aliases: ['docker', 'dockerfile', 'docker compose'] },
  { canonical: 'Kubernetes', category: 'cloud_devops', aliases: ['kubernetes', 'k8s', 'helm'] },
  { canonical: 'AWS', category: 'cloud_devops', aliases: ['aws', 'amazon web services', 'ec2', 's3', 'lambda', 'ecs'] },
  { canonical: 'GCP', category: 'cloud_devops', aliases: ['gcp', 'google cloud', 'cloud run'] },
  { canonical: 'Cloudflare', category: 'cloud_devops', aliases: ['cloudflare', 'cloudflare r2', 'cloudflare workers'] },
  { canonical: 'Terraform', category: 'cloud_devops', aliases: ['terraform', 'iac'] },
  { canonical: 'CI/CD', category: 'cloud_devops', aliases: ['ci/cd', 'github actions', 'gitlab ci'] },
  { canonical: 'ArgoCD', category: 'cloud_devops', aliases: ['argocd', 'argo cd'] },
  { canonical: 'Git', category: 'cloud_devops', aliases: ['git'] },
  { canonical: 'Linux', category: 'cloud_devops', aliases: ['linux', 'ubuntu', 'bash'] },
  { canonical: 'Nginx', category: 'cloud_devops', aliases: ['nginx'] },
  { canonical: 'Prometheus', category: 'cloud_devops', aliases: ['prometheus', 'grafana'] },

  // AI & Data
  { canonical: 'PyTorch', category: 'ai_data', aliases: ['pytorch'] },
  { canonical: 'TensorFlow', category: 'ai_data', aliases: ['tensorflow'] },
  { canonical: 'Pandas', category: 'ai_data', aliases: ['pandas', 'numpy'] },
  { canonical: 'Apache Spark', category: 'ai_data', aliases: ['spark', 'apache spark', 'pyspark'] },
  { canonical: 'RAG', category: 'ai_data', aliases: ['rag', 'retrieval augmented generation', 'rag pipelines'] },
  { canonical: 'Vercel AI SDK', category: 'ai_data', aliases: ['vercel ai sdk', 'ai sdk'] },
  { canonical: 'LLM Evaluation', category: 'ai_data', aliases: ['llm evaluation', 'llm evals', 'evals', 'prompt engineering', 'agentops', 'guardrails'] },
  { canonical: 'Multi-Agent Systems', category: 'ai_data', aliases: ['multi-agent systems', 'llm integration', 'langchain'] },

  // Testing & Performance
  { canonical: 'Playwright', category: 'testing_perf', aliases: ['playwright'] },
  { canonical: 'Vitest', category: 'testing_perf', aliases: ['vitest'] },
  { canonical: 'Jest', category: 'testing_perf', aliases: ['jest'] },
  { canonical: 'k6', category: 'testing_perf', aliases: ['k6', 'load testing'] },
  { canonical: 'Typst', category: 'testing_perf', aliases: ['typst'] },
];

const ALIAS_MAP = new Map<string, string>();
for (const def of SKILL_DEFINITIONS) {
  ALIAS_MAP.set(def.canonical.toLowerCase(), def.canonical);
  for (const alias of def.aliases) {
    ALIAS_MAP.set(alias.toLowerCase(), def.canonical);
  }
}

export const ALL_CANONICAL_SKILLS: readonly string[] = SKILL_DEFINITIONS.map((d) => d.canonical);

/**
 * Normalizes a skill label to its canonical name if present in our dictionary,
 * otherwise trims whitespace.
 */
export function normalizeSkill(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return '';
  return ALIAS_MAP.get(cleaned.toLowerCase()) ?? cleaned;
}

/**
 * Deduplicates and normalizes a list of skill tags.
 */
export function normalizeSkillList(skills: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const skill of skills) {
    const norm = normalizeSkill(skill);
    if (!norm) continue;
    const key = norm.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(norm);
    }
  }
  return out;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Deterministically extracts canonical skills mentioned in free text using
 * token-boundary matching so substrings like "go" do not falsely match "google".
 */
export function extractSkillsFromText(text: string): string[] {
  if (!text.trim()) return [];
  const found = new Set<string>();
  const lower = text.toLowerCase();

  for (const def of SKILL_DEFINITIONS) {
    const terms = [def.canonical, ...def.aliases];
    for (const term of terms) {
      const termLower = term.toLowerCase();
      // Special short terms like "go" or "ts" or "js" or "c++" need strict boundaries
      const escaped = escapeRegExp(termLower);
      const regex = new RegExp(`(?<![a-z0-9_+#.])${escaped}(?![a-z0-9_+#])`, 'i');
      if (regex.test(lower)) {
        found.add(def.canonical);
        break;
      }
    }
  }

  return Array.from(found);
}

/**
 * Extracts and normalizes numeric metrics from bullet text for deterministic
 * comparison between source Vault bullets and tailored outputs.
 *
 * Examples:
 * - "42 %" -> "42%"
 * - "1,200 ms" -> "1200ms"
 * - "$50k" -> "$50k"
 * - "2.5x" -> "2.5x"
 * - "2,400 RPS" -> "2400rps"
 */
export function extractNumericMetrics(text: string): string[] {
  if (!text.trim()) return [];
  const matches: string[] = [];

  // Currency or numeric tokens with optional scale/unit suffixes
  const pattern =
    /(?:\$\s*\d[\d,]*(?:\.\d+)?(?:\s*[kKmMbB])?\+?|\b\d[\d,]*(?:\.\d+)?(?:\s*(?:%|\+|(?:x|X|k|K|m|M|b|B|ms|s|sec|secs|min|mins|hr|hrs|hours?|days?|weeks?|months?|years?|users?|requests?|req\/s|rps|RPS|qps|QPS|MB|GB|TB|KB)\b))?)/g;

  const rawMatches = text.match(pattern) ?? [];
  const seen = new Set<string>();

  for (const raw of rawMatches) {
    const normalized = raw
      .replace(/,/g, '')
      .replace(/\s+/g, '')
      .toLowerCase();

    // Ignore standalone 4-digit years like 2024/2025/2026 when they have no unit
    if (/^(19|20)\d{2}$/.test(normalized)) {
      continue;
    }

    if (!seen.has(normalized)) {
      seen.add(normalized);
      matches.push(normalized);
    }
  }

  return matches;
}

const MONTH_INDEX: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

/**
 * Converts partial human resume dates ("Mar 2026", "July 2028", "2026-03", "2026")
 * into PostgreSQL-safe YYYY-MM-DD strings, returning null for ongoing or invalid values.
 */
export function normalizeResumeDateToIso(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /^(present|current|now|ongoing|expected)$/i.test(trimmed)) {
    return null;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const ym = trimmed.match(/^(\d{4})[-/](\d{1,2})$/);
  if (ym) {
    const m = Math.max(1, Math.min(12, Number(ym[2])));
    return `${ym[1]}-${String(m).padStart(2, '0')}-01`;
  }
  const monthYear = trimmed.match(/^([a-zA-Z]+)\.?\s+(\d{4})$/);
  if (monthYear) {
    const mm = MONTH_INDEX[monthYear[1]!.toLowerCase()];
    if (mm) return `${monthYear[2]}-${mm}-01`;
  }
  const yearOnly = trimmed.match(/^(19|20)\d{2}$/);
  if (yearOnly) {
    return `${trimmed}-01-01`;
  }
  return null;
}
