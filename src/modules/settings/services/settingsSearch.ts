import { translateDynamicKey } from '@/i18n';
import { getAllRegisteredSettings, getCategoryMeta } from '../registry/settingsRegistry';
import type { SettingSearchMatch } from '../registry/settingsTypes';

export function searchRegisteredSettings(query: string): readonly SettingSearchMatch[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return [];
  }

  const tokens = normalized.split(/\s+/).filter(Boolean);
  const items = getAllRegisteredSettings();
  const matches: SettingSearchMatch[] = [];

  for (const item of items) {
    if (item.reservedForTask) {
      continue;
    }

    const title = translateDynamicKey(item.titleKey);
    const description = translateDynamicKey(item.descriptionKey);
    const catMeta = getCategoryMeta(item.category);
    const categoryLabel = catMeta ? translateDynamicKey(catMeta.labelKey) : item.category;

    const hayTitle = title.toLowerCase();
    const hayDesc = description.toLowerCase();
    const hayKey = item.key.toLowerCase();
    const hayCat = categoryLabel.toLowerCase();
    const hayKeywords = item.keywords.join(' ').toLowerCase();

    let totalScore = 0;
    let allTokensMatched = true;

    for (const token of tokens) {
      let tokenScore = 0;
      if (hayTitle.includes(token)) tokenScore += 10;
      if (hayKey.includes(token)) tokenScore += 8;
      if (hayKeywords.includes(token)) tokenScore += 7;
      if (hayCat.includes(token)) tokenScore += 5;
      if (hayDesc.includes(token)) tokenScore += 3;

      if (tokenScore === 0) {
        allTokensMatched = false;
        break;
      }
      totalScore += tokenScore;
    }

    if (allTokensMatched && totalScore > 0) {
      matches.push({
        item,
        categoryLabel,
        title,
        description,
        score: totalScore,
      });
    }
  }

  return matches.sort((a, b) => b.score - a.score);
}
