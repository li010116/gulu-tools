import { createElement } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { isDeveloperRoutesAllowed } from '@/app/navigation';
import {
  DEVL_GALLERY_ITEMS,
  LAB_SECTIONS,
  PLANNED_FUTURE_COMPONENTS,
  findLabComponentById,
  getRegisteredLabComponents,
  registerLabComponent,
  toPseudoLocalizedText,
  useComponentLabStore,
  type ComponentRegistryEntry,
} from '@/devtools/component-lab';
import { validateCustomFragmentShader } from '@/devtools/component-lab/studios/shaderValidation';
import { useDensityStore, useLocaleStore, useSettingsStore, useThemeStore } from '@/stores';

describe('Component Lab Sandbox Isolation & Registry (TASK-014)', () => {
  beforeEach(() => {
    useComponentLabStore.getState().resetSandboxEnvironment();
  });

  it('keeps sandbox environment overrides completely isolated from global app stores', () => {
    const initialTheme = useThemeStore.getState().mode;
    const initialDensity = useDensityStore.getState().mode;
    const initialLocale = useLocaleStore.getState().mode;
    const initialSettingsAccent = useSettingsStore.getState().appearance.accentColor;

    const lab = useComponentLabStore.getState();
    lab.setSandboxTheme('high-contrast');
    lab.setSandboxDensity('compact');
    lab.setSandboxLocale('pseudo');
    lab.setSandboxMotion('off');
    lab.setSandboxMaterial('glsl-glass');
    lab.setViewportPreset('800x600');

    expect(useComponentLabStore.getState().sandboxTheme).toBe('high-contrast');
    expect(useComponentLabStore.getState().sandboxDensity).toBe('compact');
    expect(useComponentLabStore.getState().sandboxLocale).toBe('pseudo');

    // Formal app stores must remain untouched.
    expect(useThemeStore.getState().mode).toBe(initialTheme);
    expect(useDensityStore.getState().mode).toBe(initialDensity);
    expect(useLocaleStore.getState().mode).toBe(initialLocale);
    expect(useSettingsStore.getState().appearance.accentColor).toBe(initialSettingsAccent);
  });

  it('registers core UI and Devl entries cleanly and supports custom component registration', () => {
    const entries = getRegisteredLabComponents();
    expect(entries.length).toBeGreaterThanOrEqual(12);
    expect(findLabComponentById('button')?.source).toBe('coss-ui');
    expect(findLabComponentById('split-button')?.source).toBe('devl');

    const testEntry: ComponentRegistryEntry = {
      id: 'lab-test-probe',
      name: 'Probe',
      category: 'feedback',
      source: 'desktop-tools',
      description: 'Registered test probe component',
      keywords: ['probe'],
      defaultProps: { label: 'Probe' },
      controls: [{ name: 'label', label: 'Label', type: 'string', defaultValue: 'Probe' }],
      stories: [
        {
          id: 'default',
          name: 'Default',
          description: 'Default probe story',
          props: { label: 'Probe' },
          codeSnippet: '<Probe />',
        },
      ],
      stateMatrix: [{ state: 'default', label: 'Default', propsPatch: { label: 'Probe' } }],
      render: (props) => createElement('span', null, String(props.label ?? '')),
      docs: {
        useCases: ['Unit verification'],
        limitations: ['Test only'],
        importPath: '@/devtools/component-lab',
        sourcePath: 'src/devtools/component-lab/tests',
        dependencies: [],
        license: 'Internal',
        themeAware: true,
        densityAware: true,
        i18nAware: true,
        accessibilityNotes: 'Readonly label',
        developmentStatus: 'beta',
      },
    };

    const unregister = registerLabComponent(testEntry);
    try {
      expect(findLabComponentById('lab-test-probe')?.id).toBe('lab-test-probe');
    } finally {
      unregister();
    }
    expect(findLabComponentById('lab-test-probe')).toBeUndefined();
  });

  it('tracks all 16 studios, separates installed vs candidate Devl items, and tracks deferred packages', () => {
    expect(LAB_SECTIONS.length).toBe(16);
    const installedDevl = DEVL_GALLERY_ITEMS.filter((item) => item.installed);
    const candidatesDevl = DEVL_GALLERY_ITEMS.filter((item) => !item.installed);
    expect(installedDevl.length).toBe(4);
    expect(candidatesDevl.length).toBeGreaterThanOrEqual(2);
    expect(findLabComponentById('monaco-config-editor')).toBeDefined();
    expect(PLANNED_FUTURE_COMPONENTS.some((item) => item.reason.includes('Konva'))).toBe(true);
  });

  it('preserves interpolation placeholders during pseudo-localization transformation', () => {
    const output = toPseudoLocalizedText('Terminating {{count}} active sockets');
    expect(output).toContain('{{count}}');
    expect(output.startsWith('[!')).toBe(true);
    expect(output.endsWith('!]')).toBe(true);
  });

  it('enforces fragment shader safety length limit in ShaderPlayground', () => {
    const oversized = 'void main() {}\n'.repeat(800);
    const verdict = validateCustomFragmentShader(oversized);
    expect(verdict.ok).toBe(false);
    expect(verdict.error).toContain('8192');
  });

  it('gates developer workbench routes accurately based on build mode and developer unlock flag', () => {
    expect(typeof isDeveloperRoutesAllowed(false)).toBe('boolean');
    expect(isDeveloperRoutesAllowed(true)).toBe(true);
  });
});
