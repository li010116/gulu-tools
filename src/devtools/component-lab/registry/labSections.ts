import type { LabSectionGroup, LabSectionId } from './labTypes';

export interface LabSectionMeta {
  readonly id: LabSectionId;
  readonly group: LabSectionGroup;
  readonly titleKey: string;
  readonly descriptionKey: string;
  readonly keywords: readonly string[];
}

export const LAB_SECTION_GROUPS: readonly {
  readonly id: LabSectionGroup;
  readonly labelKey: string;
}[] = [
  { id: 'overview', labelKey: 'componentLab:groups.overview' },
  { id: 'foundations', labelKey: 'componentLab:groups.foundations' },
  { id: 'components', labelKey: 'componentLab:groups.components' },
  { id: 'motion-materials', labelKey: 'componentLab:groups.motionMaterials' },
  { id: 'quality', labelKey: 'componentLab:groups.quality' },
  { id: 'runtime', labelKey: 'componentLab:groups.runtime' },
];

export const LAB_SECTIONS: readonly LabSectionMeta[] = [
  {
    id: 'overview',
    group: 'overview',
    titleKey: 'componentLab:sections.overview.title',
    descriptionKey: 'componentLab:sections.overview.description',
    keywords: ['overview', 'catalog', 'search', 'favorites', 'recent'],
  },
  {
    id: 'tokens',
    group: 'foundations',
    titleKey: 'componentLab:sections.tokens.title',
    descriptionKey: 'componentLab:sections.tokens.description',
    keywords: ['tokens', 'css variables', 'color', 'typography', 'spacing', 'radius', 'z-index'],
  },
  {
    id: 'themes',
    group: 'foundations',
    titleKey: 'componentLab:sections.themes.title',
    descriptionKey: 'componentLab:sections.themes.description',
    keywords: ['theme', 'light', 'dark', 'high contrast', 'accent'],
  },
  {
    id: 'density',
    group: 'foundations',
    titleKey: 'componentLab:sections.density.title',
    descriptionKey: 'componentLab:sections.density.description',
    keywords: ['density', 'compact', 'standard', 'comfortable', 'spacing'],
  },
  {
    id: 'ui-gallery',
    group: 'components',
    titleKey: 'componentLab:sections.uiGallery.title',
    descriptionKey: 'componentLab:sections.uiGallery.description',
    keywords: ['components', 'stories', 'controls', 'state matrix', 'coss', 'base ui'],
  },
  {
    id: 'devl-gallery',
    group: 'components',
    titleKey: 'componentLab:sections.devlGallery.title',
    descriptionKey: 'componentLab:sections.devlGallery.description',
    keywords: ['devl', 'split button', 'status pill', 'overflow breadcrumb', 'colour field'],
  },
  {
    id: 'icons',
    group: 'components',
    titleKey: 'componentLab:sections.icons.title',
    descriptionKey: 'componentLab:sections.icons.description',
    keywords: ['icons', 'lucide', 'animated icon', 'glass icon', 'status icon', 'jiggicons'],
  },
  {
    id: 'motion',
    group: 'motion-materials',
    titleKey: 'componentLab:sections.motion.title',
    descriptionKey: 'componentLab:sections.motion.description',
    keywords: ['motion', 'spring', 'duration', 'easing', 'reduced motion', 'animation'],
  },
  {
    id: 'materials',
    group: 'motion-materials',
    titleKey: 'componentLab:sections.materials.title',
    descriptionKey: 'componentLab:sections.materials.description',
    keywords: ['material', 'glass', 'frosted', 'acrylic', 'liquid glass', 'dwm'],
  },
  {
    id: 'shaders',
    group: 'motion-materials',
    titleKey: 'componentLab:sections.shaders.title',
    descriptionKey: 'componentLab:sections.shaders.description',
    keywords: ['shader', 'glsl', 'webgl', 'uniform', 'refraction', 'fresnel'],
  },
  {
    id: 'localization',
    group: 'quality',
    titleKey: 'componentLab:sections.localization.title',
    descriptionKey: 'componentLab:sections.localization.description',
    keywords: ['i18n', 'localization', 'pseudo', 'zh-cn', 'zh-tw', 'en-us', 'intl'],
  },
  {
    id: 'accessibility',
    group: 'quality',
    titleKey: 'componentLab:sections.accessibility.title',
    descriptionKey: 'componentLab:sections.accessibility.description',
    keywords: ['a11y', 'accessibility', 'contrast', 'aria', 'focus', 'tab order', 'wcag'],
  },
  {
    id: 'layout',
    group: 'quality',
    titleKey: 'componentLab:sections.layout.title',
    descriptionKey: 'componentLab:sections.layout.description',
    keywords: ['layout', 'viewport', 'dpi', 'split pane', 'shell', 'overflow'],
  },
  {
    id: 'windows',
    group: 'runtime',
    titleKey: 'componentLab:sections.windows.title',
    descriptionKey: 'componentLab:sections.windows.description',
    keywords: ['window', 'multi-monitor', 'tauri', 'always on top', 'bounds'],
  },
  {
    id: 'desktop',
    group: 'runtime',
    titleKey: 'componentLab:sections.desktop.title',
    descriptionKey: 'componentLab:sections.desktop.description',
    keywords: ['shortcuts', 'tray', 'autostart', 'notifications', 'tasks', 'commands'],
  },
  {
    id: 'performance',
    group: 'runtime',
    titleKey: 'componentLab:sections.performance.title',
    descriptionKey: 'componentLab:sections.performance.description',
    keywords: ['performance', 'fps', 'stress test', 'dom', 'webgl', 'long tasks'],
  },
];
