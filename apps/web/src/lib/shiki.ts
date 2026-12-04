import { createHighlighter, type Highlighter } from 'shiki';
import { getCurrentResolvedTheme, type ResolvedTheme } from './theme';

const PRELOADED_LANGS = [
  'typescript',
  'tsx',
  'javascript',
  'jsx',
  'bash',
  'shell',
  'json',
  'yaml',
  'sql',
  'markdown',
  'python',
  'dockerfile',
  'css',
  'html',
  'diff',
];

const LANG_ALIASES: Record<string, string> = {
  ts: 'typescript',
  js: 'javascript',
  sh: 'bash',
  zsh: 'bash',
  yml: 'yaml',
  py: 'python',
  md: 'markdown',
  docker: 'dockerfile',
};

let highlighterPromise: Promise<Highlighter> | null = null;

function getHighlighter(): Promise<Highlighter> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighter({
      themes: ['vitesse-dark', 'vitesse-light'],
      langs: PRELOADED_LANGS,
    });
  }
  return highlighterPromise;
}

export async function highlightCode(
  code: string,
  rawLang?: string,
  themeOverride?: ResolvedTheme
): Promise<string | null> {
  const normalized = (rawLang ?? '').toLowerCase().trim();
  const lang = LANG_ALIASES[normalized] ?? normalized;
  const resolved = themeOverride ?? getCurrentResolvedTheme();

  try {
    const hl = await getHighlighter();
    const loaded = hl.getLoadedLanguages();
    const targetLang = lang && loaded.includes(lang) ? lang : 'text';
    return hl.codeToHtml(code, {
      lang: targetLang,
      theme: resolved === 'light' ? 'vitesse-light' : 'vitesse-dark',
    });
  } catch {
    return null;
  }
}
