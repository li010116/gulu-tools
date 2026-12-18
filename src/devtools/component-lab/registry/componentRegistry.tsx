import { Activity, Bell, Check, Download, Plus, RefreshCw, Sparkles } from 'lucide-react';
import { CoreUsageGrid, RealtimeChart, ResourceGauge, Sparkline } from '@/components/charts';
import { ConfigDiffViewer, ConfigEditor } from '@/components/editors';
import { LogStream } from '@/components/logs';
import {
  DataGrid,
  EmptyState,
  FilterBar,
  KeyValueList,
  List,
  ListItem,
  MetricCard,
  PropertyGrid,
  TableToolbar,
} from '@/components/data-display';
import { ShortcutLabel } from '@/components/desktop';
import { ColourField } from '@/components/devl/colour-field';
import { OverflowBreadcrumb } from '@/components/devl/overflow-breadcrumb';
import { SplitButton } from '@/components/devl/split-button';
import { StatusPill } from '@/components/devl/status-pill';
import { GlassPanel } from '@/components/effects';
import { Banner, CircularProgress, ErrorState, LoadingState } from '@/components/feedback';
import { AnimatedIcon, GlassIcon, StatusIcon } from '@/components/icons';
import { AnimatedNumber } from '@/components/motion';
import { HotkeyRecorder } from '@/components/shortcuts';
import {
  Accordion,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { CopyButton, IconButton } from '@/components/ui/button-extras';
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmDialog, DangerDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Drawer,
  DrawerClose,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer';
import { Group } from '@/components/ui/group';
import { Input } from '@/components/ui/input';
import { PasswordInput, SearchInput } from '@/components/ui/input-extras';
import { Label } from '@/components/ui/label';
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from '@/components/ui/menu';
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from '@/components/ui/number-field';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import { Panel } from '@/components/ui/panel';
import { Popover, PopoverPopup, PopoverTrigger } from '@/components/ui/popover';
import { Progress, ProgressIndicator, ProgressTrack } from '@/components/ui/progress';
import { Radio, RadioGroup } from '@/components/ui/radio-group';
import { ScrollArea } from '@/components/ui/scroll-area';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Slider } from '@/components/ui/slider';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Toggle } from '@/components/ui/toggle';
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/shared/utils/cn';
import type { ComponentRegistryEntry, DevlGalleryItem, PlannedComponentNote } from './labTypes';

const INITIAL_COMPONENTS: readonly ComponentRegistryEntry[] = [
  {
    id: 'button',
    name: 'Button',
    category: 'actions',
    description:
      'Primary, outline, secondary, ghost, and destructive action trigger with loading, icon, and WCAG AA hit-target density scaling.',
    source: 'coss-ui',
    originUrl: 'https://coss.com/ui',
    keywords: ['button', 'action', 'primary', 'destructive', 'loading'],
    defaultProps: {
      label: 'Execute Action',
      variant: 'default',
      size: 'default',
      disabled: false,
      loading: false,
      showIcon: false,
    },
    controls: [
      { name: 'label', label: 'Label', type: 'string', defaultValue: 'Execute Action' },
      {
        name: 'variant',
        label: 'Variant',
        type: 'enum',
        options: [
          { label: 'Default (Primary)', value: 'default' },
          { label: 'Outline', value: 'outline' },
          { label: 'Secondary', value: 'secondary' },
          { label: 'Ghost', value: 'ghost' },
          { label: 'Destructive', value: 'destructive' },
          { label: 'Destructive Outline', value: 'destructive-outline' },
        ],
        defaultValue: 'default',
      },
      {
        name: 'size',
        label: 'Size',
        type: 'size',
        options: [
          { label: 'xs', value: 'xs' },
          { label: 'sm', value: 'sm' },
          { label: 'default', value: 'default' },
          { label: 'lg', value: 'lg' },
          { label: 'xl', value: 'xl' },
        ],
        defaultValue: 'default',
      },
      { name: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
      { name: 'loading', label: 'Loading', type: 'boolean', defaultValue: false },
      { name: 'showIcon', label: 'Leading Icon', type: 'boolean', defaultValue: false },
    ],
    stories: [
      {
        id: 'default',
        name: 'Primary Default',
        description: 'Standard desktop action button bound to density height tokens.',
        props: {
          label: 'Execute Action',
          variant: 'default',
          size: 'default',
          loading: false,
          disabled: false,
        },
        codeSnippet: `<Button variant="default">Execute Action</Button>`,
      },
      {
        id: 'danger',
        name: 'Destructive Action',
        description: 'High-visibility destructive operation button.',
        props: { label: 'Terminate Process', variant: 'destructive', showIcon: true },
        codeSnippet: `<Button variant="destructive">\n  <Shield className="size-4" />\n  Terminate Process\n</Button>`,
      },
      {
        id: 'loading',
        name: 'Loading Spinner',
        description: 'Preserves layout width while executing async IPC work.',
        props: { label: 'Saving...', variant: 'default', loading: true },
        codeSnippet: `<Button loading>Saving...</Button>`,
      },
      {
        id: 'group',
        name: 'Button Group',
        description: 'Grouped related actions inside Toolbar or Detail Header.',
        props: { label: 'Grouped', variant: 'outline' },
        codeSnippet: `<Group>\n  <Button variant="outline">Start</Button>\n  <Button variant="outline">Restart</Button>\n  <Button variant="destructive-outline">Stop</Button>\n</Group>`,
      },
    ],
    stateMatrix: [
      { state: 'default', label: 'Default', propsPatch: { disabled: false, loading: false } },
      {
        state: 'hover',
        label: 'Hover (Visual)',
        propsPatch: { _visual: 'hover' },
        simulatedVisual: true,
        note: 'Simulated hover border/background preview',
      },
      {
        state: 'focus',
        label: 'Focus Ring (Visual)',
        propsPatch: { _visual: 'focus' },
        simulatedVisual: true,
        note: 'Simulated focus ring preview',
      },
      { state: 'loading', label: 'Loading', propsPatch: { loading: true } },
      { state: 'disabled', label: 'Disabled', propsPatch: { disabled: true } },
    ],
    docs: {
      useCases: [
        'Form submit and confirmation triggers',
        'Toolbar commands',
        'Row-level quick actions',
      ],
      limitations: ['Keep destructive actions behind DangerDialog for irreversible operations.'],
      importPath: "import { Button } from '@/components/ui/button';",
      sourcePath: 'src/components/ui/button.tsx',
      dependencies: ['@base-ui/react', 'class-variance-authority'],
      license: 'MIT (coss ui)',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes:
        'Supports focus-visible rings, aria-busy via loading, and ≥24px WCAG 2.2 AA touch targets in Compact mode.',
      developmentStatus: 'stable',
    },
    render: (props, ctx) => {
      const visual = ctx.simulatedState ?? (props._visual as string | undefined);
      if (props.label === 'Grouped') {
        return (
          <Group>
            <Button variant="outline">Start</Button>
            <Button variant="outline">Restart</Button>
            <Button variant="destructive-outline">Stop</Button>
          </Group>
        );
      }
      return (
        <Button
          className={cn(
            visual === 'hover' && 'opacity-90 ring-1 ring-(--dt-border-strong)',
            visual === 'focus' &&
              'ring-2 ring-(--dt-focus-ring) ring-offset-2 ring-offset-background',
          )}
          disabled={Boolean(props.disabled)}
          loading={Boolean(props.loading)}
          size={(props.size as 'xs' | 'sm' | 'default' | 'lg' | 'xl') ?? 'default'}
          variant={
            (props.variant as
              | 'default'
              | 'outline'
              | 'secondary'
              | 'ghost'
              | 'destructive'
              | 'destructive-outline') ?? 'default'
          }
        >
          {props.showIcon ? <Sparkles aria-hidden="true" className="size-4" /> : null}
          {String(props.label ?? 'Execute Action')}
        </Button>
      );
    },
  },
  {
    id: 'icon-copy-button',
    name: 'IconButton & CopyButton',
    category: 'actions',
    description:
      'Accessible icon-only action button with mandatory aria-label/tooltip, plus clipboard CopyButton with automatic check feedback.',
    source: 'coss-ui',
    keywords: ['icon button', 'copy', 'clipboard', 'tooltip'],
    defaultProps: {
      tooltipLabel: 'Refresh snapshot',
      variant: 'outline',
      size: 'icon-sm',
      disabled: false,
      copyValue: 'http://127.0.0.1:8080',
    },
    controls: [
      {
        name: 'tooltipLabel',
        label: 'Aria / Tooltip Label',
        type: 'string',
        defaultValue: 'Refresh snapshot',
      },
      {
        name: 'variant',
        label: 'Variant',
        type: 'select',
        options: [
          { label: 'Ghost', value: 'ghost' },
          { label: 'Outline', value: 'outline' },
          { label: 'Default', value: 'default' },
        ],
        defaultValue: 'outline',
      },
      {
        name: 'size',
        label: 'Size',
        type: 'size',
        options: [
          { label: 'icon-xs', value: 'icon-xs' },
          { label: 'icon-sm', value: 'icon-sm' },
          { label: 'icon', value: 'icon' },
          { label: 'icon-lg', value: 'icon-lg' },
        ],
        defaultValue: 'icon-sm',
      },
      {
        name: 'copyValue',
        label: 'Copy Value',
        type: 'string',
        defaultValue: 'http://127.0.0.1:8080',
      },
      { name: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
    ],
    stories: [
      {
        id: 'default',
        name: 'Icon & Copy Pair',
        description: 'IconButton paired with CopyButton in compact toolbars.',
        props: { tooltipLabel: 'Refresh snapshot', variant: 'outline' },
        codeSnippet: `<TooltipProvider>\n  <IconButton icon={<RefreshCw />} label="Refresh snapshot" />\n  <CopyButton value="http://127.0.0.1:8080" />\n</TooltipProvider>`,
      },
    ],
    stateMatrix: [
      { state: 'default', label: 'Default', propsPatch: { disabled: false } },
      { state: 'disabled', label: 'Disabled', propsPatch: { disabled: true } },
    ],
    docs: {
      useCases: ['Toolbar icon triggers', 'Copying endpoints, PIDs, and command outputs'],
      limitations: ['Always wrap IconButton inside TooltipProvider (provided at shell root).'],
      importPath: "import { CopyButton, IconButton } from '@/components/ui/button-extras';",
      sourcePath: 'src/components/ui/button-extras.tsx',
      dependencies: ['lucide-react'],
      license: 'MIT',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes: 'Enforces non-empty label prop on IconButton for screen readers.',
      developmentStatus: 'stable',
    },
    render: (props) => (
      <TooltipProvider>
        <div className="flex items-center gap-2">
          <IconButton
            disabled={Boolean(props.disabled)}
            icon={<RefreshCw className="size-4" />}
            label={String(props.tooltipLabel ?? 'Refresh')}
            size={(props.size as 'icon-xs' | 'icon-sm' | 'icon' | 'icon-lg') ?? 'icon-sm'}
            variant={(props.variant as 'ghost' | 'outline' | 'default') ?? 'outline'}
          />
          <CopyButton
            disabled={Boolean(props.disabled)}
            value={String(props.copyValue ?? 'http://127.0.0.1:8080')}
            variant="outline"
          />
          <Toggle aria-label="Pin rule" variant="outline">
            <Bell className="size-4" />
          </Toggle>
        </div>
      </TooltipProvider>
    ),
  },
  {
    id: 'split-button',
    name: 'SplitButton (Devl)',
    category: 'devl',
    description:
      'Official Devl split action trigger combining a primary command with a remembering dropdown action menu and inline execution feedback.',
    source: 'devl',
    originUrl: 'https://devl.dev/components/split-button',
    keywords: ['devl', 'split button', 'menu', 'remember'],
    defaultProps: {
      variant: 'default',
      remember: true,
      disabled: false,
    },
    controls: [
      {
        name: 'variant',
        label: 'Variant',
        type: 'enum',
        options: [
          { label: 'Default', value: 'default' },
          { label: 'Outline', value: 'outline' },
        ],
        defaultValue: 'default',
      },
      { name: 'remember', label: 'Remember Last Action', type: 'boolean', defaultValue: true },
      { name: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
    ],
    stories: [
      {
        id: 'default',
        name: 'Export & Deploy Split',
        description: 'Demonstrates primary trigger with secondary menu variants.',
        props: { variant: 'default', remember: true },
        codeSnippet: `<SplitButton\n  remember\n  actions={[\n    { id: 'save', label: 'Save Profile', icon: <Check /> },\n    { id: 'export', label: 'Export JSON', icon: <Download /> },\n  ]}\n/>`,
      },
    ],
    stateMatrix: [
      { state: 'default', label: 'Default', propsPatch: { disabled: false } },
      { state: 'outline', label: 'Outline', propsPatch: { variant: 'outline' } },
      { state: 'disabled', label: 'Disabled', propsPatch: { disabled: true } },
    ],
    docs: {
      useCases: ['Multi-mode Save/Export/Start commands', 'Quick repeat actions in toolbars'],
      limitations: ['Keep dropdown actions to 2–5 items so menu scanning remains instant.'],
      importPath: "import { SplitButton } from '@/components/devl/split-button';",
      sourcePath: 'src/components/devl/split-button.tsx',
      dependencies: ['motion/react', 'lucide-react', '@coss/button', '@coss/menu'],
      license: 'MIT (Devl)',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes:
        'Separate triggers for primary invoke and menu expand with accessible label.',
      developmentStatus: 'adapter',
    },
    render: (props) => (
      <SplitButton
        actions={[
          {
            id: 'apply',
            label: 'Apply Profile',
            icon: <Check className="size-3.5" />,
            done: 'Applied',
          },
          {
            id: 'export',
            label: 'Export Bundle',
            icon: <Download className="size-3.5" />,
            done: 'Exported',
          },
          { id: 'run', label: 'Run Check', icon: <Activity className="size-3.5" />, done: 'Done' },
        ]}
        disabled={Boolean(props.disabled)}
        remember={Boolean(props.remember)}
        variant={(props.variant as 'default' | 'outline') ?? 'default'}
      />
    ),
  },
  {
    id: 'status-pill',
    name: 'StatusPill (Devl)',
    category: 'devl',
    description:
      'Official Devl animated phase-cycling pill with Reduced Motion fallback and localized completion label.',
    source: 'devl',
    originUrl: 'https://devl.dev/components/status-pill',
    keywords: ['devl', 'status', 'pill', 'phase', 'loading'],
    defaultProps: {
      size: 'default',
      done: false,
      loop: true,
      doneLabel: 'Completed',
    },
    controls: [
      {
        name: 'size',
        label: 'Size',
        type: 'size',
        options: [
          { label: 'sm', value: 'sm' },
          { label: 'default', value: 'default' },
        ],
        defaultValue: 'default',
      },
      { name: 'done', label: 'Done State', type: 'boolean', defaultValue: false },
      { name: 'loop', label: 'Loop Phases', type: 'boolean', defaultValue: true },
      { name: 'doneLabel', label: 'Done Label', type: 'string', defaultValue: 'Completed' },
    ],
    stories: [
      {
        id: 'default',
        name: 'Active Phases',
        description: 'Cycles smoothly across multi-step operations.',
        props: { done: false, loop: true },
        codeSnippet: `<StatusPill loop phases={['Connecting', 'Syncing', 'Verifying']} />`,
      },
      {
        id: 'done',
        name: 'Completed Pill',
        description: 'Terminal state indicator.',
        props: { done: true, doneLabel: 'Synced' },
        codeSnippet: `<StatusPill done doneLabel="Synced" />`,
      },
    ],
    stateMatrix: [
      { state: 'running', label: 'Running Phases', propsPatch: { done: false, loop: true } },
      { state: 'done', label: 'Done', propsPatch: { done: true } },
    ],
    docs: {
      useCases: ['Background sync status', 'Multi-step check feedback'],
      limitations: ['Avoid placing dozens of looping StatusPills simultaneously inside tables.'],
      importPath: "import { StatusPill } from '@/components/devl/status-pill';",
      sourcePath: 'src/components/devl/status-pill.tsx',
      dependencies: ['motion/react'],
      license: 'MIT (Devl)',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes: 'Respects useReducedMotion() and avoids motion-only status cues.',
      developmentStatus: 'adapter',
    },
    render: (props) => (
      <StatusPill
        done={Boolean(props.done)}
        doneLabel={String(props.doneLabel ?? 'Completed')}
        loop={Boolean(props.loop)}
        phases={['Scanning Ports', 'Inspecting Tree', 'Formatting']}
        size={(props.size as 'sm' | 'default') ?? 'default'}
      />
    ),
  },
  {
    id: 'overflow-breadcrumb',
    name: 'OverflowBreadcrumb (Devl)',
    category: 'devl',
    description:
      'Responsive breadcrumb that dynamically collapses middle path segments into an overflow menu on narrow viewports.',
    source: 'devl',
    originUrl: 'https://devl.dev/components/overflow-breadcrumb',
    keywords: ['devl', 'breadcrumb', 'overflow', 'navigation'],
    defaultProps: {
      maxCurrentWidth: 180,
    },
    controls: [
      {
        name: 'maxCurrentWidth',
        label: 'Max Current Width (px)',
        type: 'slider',
        min: 90,
        max: 300,
        step: 10,
        defaultValue: 180,
      },
    ],
    stories: [
      {
        id: 'default',
        name: 'Deep Path',
        description: 'Auto-collapses segments inside constrained containers.',
        props: { maxCurrentWidth: 180 },
        codeSnippet: `<OverflowBreadcrumb\n  segments={[\n    { id: 'root', label: 'Desktop Tools' },\n    { id: 'ws', label: 'Workspace' },\n    { id: 'sub', label: 'Networking' },\n    { id: 'leaf', label: 'Local Tunnel 8080' },\n  ]}\n/>`,
      },
    ],
    stateMatrix: [
      { state: 'default', label: 'Standard', propsPatch: { maxCurrentWidth: 180 } },
      { state: 'narrow', label: 'Narrow Truncated', propsPatch: { maxCurrentWidth: 96 } },
    ],
    docs: {
      useCases: ['Nested file paths, URL routes, and inspector breadcrumbing'],
      limitations: ['Container should allow ResizeObserver measurements cleanly.'],
      importPath: "import { OverflowBreadcrumb } from '@/components/devl/overflow-breadcrumb';",
      sourcePath: 'src/components/devl/overflow-breadcrumb.tsx',
      dependencies: ['motion/react', 'lucide-react', '@coss/menu'],
      license: 'MIT (Devl)',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes: 'Keyboard-accessible overflow dropdown trigger.',
      developmentStatus: 'adapter',
    },
    render: (props) => (
      <div className="max-w-md rounded-md border border-(--dt-border-subtle) bg-(--dt-surface-base) p-2">
        <OverflowBreadcrumb
          maxCurrentWidth={Number(props.maxCurrentWidth ?? 180)}
          segments={[
            { id: 'root', label: 'Desktop Tools' },
            { id: 'frp', label: 'FRP Manager' },
            { id: 'profiles', label: 'Production Tunnels' },
            { id: 'edge', label: 'cn-east-tunnel-8080.toml' },
          ]}
        />
      </div>
    ),
  },
  {
    id: 'colour-field',
    name: 'ColourField (Devl)',
    category: 'devl',
    description:
      'Precision OKLCH & Hex color field with gamut mapping, contrast preview, and clipboard copy.',
    source: 'devl',
    originUrl: 'https://devl.dev/components/colour-field',
    keywords: ['devl', 'color', 'oklch', 'hex', 'picker'],
    defaultProps: {
      label: 'Accent Token',
      defaultValue: '#2563EB',
    },
    controls: [
      { name: 'label', label: 'Label', type: 'string', defaultValue: 'Accent Token' },
      { name: 'defaultValue', label: 'Initial Hex', type: 'color', defaultValue: '#2563EB' },
    ],
    stories: [
      {
        id: 'default',
        name: 'OKLCH Picker',
        description: 'Interactive 2D lightness/chroma plane and hue slider.',
        props: { label: 'Accent Token', defaultValue: '#2563EB' },
        codeSnippet: `<ColourField label="Accent Token" defaultValue="#2563EB" />`,
      },
    ],
    stateMatrix: [{ state: 'default', label: 'Interactive', propsPatch: {} }],
    docs: {
      useCases: ['Theme accent picking', 'Screenshot annotation color control'],
      limitations: ['Keep one ColourField mounted at a time inside drawers or popovers.'],
      importPath: "import { ColourField } from '@/components/devl/colour-field';",
      sourcePath: 'src/components/devl/colour-field.tsx',
      dependencies: ['motion/react', '@coss/button'],
      license: 'MIT (Devl)',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes: '2D color plane supports Arrow key stepping (+Shift for 5x steps).',
      developmentStatus: 'adapter',
    },
    render: (props) => (
      <div className="max-w-sm">
        <ColourField label={String(props.label ?? 'Accent Token')} />
      </div>
    ),
  },
  {
    id: 'input-and-search',
    name: 'Input, SearchInput & PasswordInput',
    category: 'inputs',
    description:
      'Base text inputs with CJK IME composition protection in SearchInput, clear action, error validation state, and password visibility toggle.',
    source: 'coss-ui',
    keywords: ['input', 'search', 'password', 'textarea', 'number', 'ime'],
    defaultProps: {
      placeholder: 'Filter by port, PID, or endpoint...',
      disabled: false,
      readOnly: false,
      invalid: false,
      mode: 'search',
    },
    controls: [
      {
        name: 'mode',
        label: 'Input Kind',
        type: 'enum',
        options: [
          { label: 'SearchInput', value: 'search' },
          { label: 'Text Input', value: 'text' },
          { label: 'PasswordInput', value: 'password' },
          { label: 'NumberField', value: 'number' },
          { label: 'Textarea', value: 'textarea' },
        ],
        defaultValue: 'search',
      },
      {
        name: 'placeholder',
        label: 'Placeholder',
        type: 'string',
        defaultValue: 'Filter by port, PID, or endpoint...',
      },
      { name: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
      { name: 'readOnly', label: 'Read Only', type: 'boolean', defaultValue: false },
      { name: 'invalid', label: 'Error / Invalid', type: 'boolean', defaultValue: false },
    ],
    stories: [
      {
        id: 'default',
        name: 'IME-Safe SearchInput',
        description: 'Delays search callback while Chinese IME composition is active.',
        props: { mode: 'search', placeholder: 'Filter by port, PID, or endpoint...' },
        codeSnippet: `<SearchInput placeholder="Filter by port, PID, or endpoint..." onSearch={handleSearch} />`,
      },
      {
        id: 'password',
        name: 'PasswordInput',
        description: 'Includes accessible show/hide visibility toggle without storing secrets.',
        props: { mode: 'password', placeholder: 'Enter token or passphrase...' },
        codeSnippet: `<PasswordInput placeholder="Enter token or passphrase..." />`,
      },
      {
        id: 'number',
        name: 'NumberField',
        description: 'Numeric stepper input with decrement/increment buttons.',
        props: { mode: 'number' },
        codeSnippet: `<NumberField defaultValue={8080} min={1} max={65535}>\n  <NumberFieldGroup>\n    <NumberFieldDecrement />\n    <NumberFieldInput />\n    <NumberFieldIncrement />\n  </NumberFieldGroup>\n</NumberField>`,
      },
    ],
    stateMatrix: [
      {
        state: 'default',
        label: 'Default',
        propsPatch: { disabled: false, readOnly: false, invalid: false },
      },
      { state: 'error', label: 'Invalid / Error', propsPatch: { invalid: true } },
      { state: 'readonly', label: 'Readonly', propsPatch: { readOnly: true } },
      { state: 'disabled', label: 'Disabled', propsPatch: { disabled: true } },
    ],
    docs: {
      useCases: [
        'Filter toolbars (SearchInput)',
        'Forms & ports (NumberField)',
        'Secrets entry (PasswordInput)',
      ],
      limitations: ['Never persist PasswordInput raw values to plain settings or logs.'],
      importPath: "import { SearchInput, PasswordInput } from '@/components/ui/input-extras';",
      sourcePath: 'src/components/ui/input-extras.tsx',
      dependencies: ['@base-ui/react', 'lucide-react'],
      license: 'MIT',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes: 'Proper aria-invalid and CJK composition guard.',
      developmentStatus: 'stable',
    },
    render: (props) => {
      const mode = String(props.mode ?? 'search');
      const common = {
        disabled: Boolean(props.disabled),
        readOnly: Boolean(props.readOnly),
        'aria-invalid': Boolean(props.invalid) || undefined,
      };
      return (
        <div className="max-w-sm space-y-2">
          {mode === 'search' ? (
            <SearchInput placeholder={String(props.placeholder ?? '')} {...common} />
          ) : mode === 'password' ? (
            <PasswordInput placeholder={String(props.placeholder ?? '')} {...common} />
          ) : mode === 'number' ? (
            <NumberField defaultValue={8080} disabled={Boolean(props.disabled)} max={65535} min={1}>
              <NumberFieldGroup>
                <NumberFieldDecrement />
                <NumberFieldInput />
                <NumberFieldIncrement />
              </NumberFieldGroup>
            </NumberField>
          ) : mode === 'textarea' ? (
            <Textarea placeholder={String(props.placeholder ?? '')} rows={3} {...common} />
          ) : (
            <Input placeholder={String(props.placeholder ?? '')} {...common} />
          )}
        </div>
      );
    },
  },
  {
    id: 'selection-controls',
    name: 'Select, Switch, Checkbox, Radio & Slider',
    category: 'selection',
    description:
      'Unified selection primitives synced with Density control dimensions and keyboard accessibility.',
    source: 'coss-ui',
    keywords: ['select', 'switch', 'checkbox', 'radio', 'slider', 'segmented'],
    defaultProps: {
      disabled: false,
      checked: true,
      indeterminate: false,
      sliderValue: 64,
    },
    controls: [
      { name: 'checked', label: 'Checked / Switch On', type: 'boolean', defaultValue: true },
      {
        name: 'indeterminate',
        label: 'Checkbox Indeterminate',
        type: 'boolean',
        defaultValue: false,
      },
      { name: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
      {
        name: 'sliderValue',
        label: 'Slider Value',
        type: 'slider',
        min: 0,
        max: 100,
        step: 1,
        defaultValue: 64,
      },
    ],
    stories: [
      {
        id: 'default',
        name: 'Selection Suite',
        description: 'Combined Select, Switch, Checkbox, RadioGroup, Slider, and SegmentedControl.',
        props: { checked: true, disabled: false, sliderValue: 64 },
        codeSnippet: `<Switch checked />\n<Checkbox indeterminate={false} />\n<SegmentedControl><SegmentedControlButton active>All</SegmentedControlButton></SegmentedControl>`,
      },
    ],
    stateMatrix: [
      { state: 'checked', label: 'Checked', propsPatch: { checked: true, indeterminate: false } },
      {
        state: 'unchecked',
        label: 'Unchecked',
        propsPatch: { checked: false, indeterminate: false },
      },
      { state: 'indeterminate', label: 'Indeterminate', propsPatch: { indeterminate: true } },
      { state: 'disabled', label: 'Disabled', propsPatch: { disabled: true } },
    ],
    docs: {
      useCases: ['Settings forms', 'Table row selection', 'Filter toggles'],
      limitations: ['Pass portalContainer on SelectPopup inside isolated preview boxes.'],
      importPath: "import { Switch } from '@/components/ui/switch';",
      sourcePath: 'src/components/ui/switch.tsx',
      dependencies: ['@base-ui/react'],
      license: 'MIT (coss ui)',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes: 'Full keyboard activation and focus-visible outlines.',
      developmentStatus: 'stable',
    },
    render: (props, ctx) => (
      <div className="flex max-w-md flex-col gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Switch checked={Boolean(props.checked)} disabled={Boolean(props.disabled)} />
            <Label>Switch</Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              checked={Boolean(props.checked)}
              disabled={Boolean(props.disabled)}
              indeterminate={Boolean(props.indeterminate)}
            />
            <Label>Checkbox</Label>
          </div>
          <RadioGroup defaultValue="tcp" disabled={Boolean(props.disabled)}>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <Radio value="tcp" />
                <Label>TCP</Label>
              </div>
              <div className="flex items-center gap-1.5">
                <Radio value="udp" />
                <Label>UDP</Label>
              </div>
            </div>
          </RadioGroup>
        </div>

        <Select defaultValue="standard" disabled={Boolean(props.disabled)}>
          <SelectTrigger className="w-48" size="sm">
            <SelectValue>Standard</SelectValue>
          </SelectTrigger>
          <SelectPopup portalProps={{ container: ctx.portalContainer }}>
            <SelectItem value="compact">Compact</SelectItem>
            <SelectItem value="standard">Standard</SelectItem>
            <SelectItem value="comfortable">Comfortable</SelectItem>
          </SelectPopup>
        </Select>

        <Slider
          disabled={Boolean(props.disabled)}
          getAriaLabel={() => 'Preview slider'}
          value={Number(props.sliderValue ?? 64)}
        />

        <SegmentedControl>
          <SegmentedControlItem value="all">All</SegmentedControlItem>
          <SegmentedControlItem value="listening">Listening</SegmentedControlItem>
          <SegmentedControlItem value="established">Established</SegmentedControlItem>
        </SegmentedControl>
      </div>
    ),
  },
  {
    id: 'navigation-suite',
    name: 'Tabs, Breadcrumb & Pagination',
    category: 'navigation',
    description: 'Workspace navigation tabs, structured breadcrumbs, and paginated controls.',
    source: 'coss-ui',
    keywords: ['tabs', 'breadcrumb', 'pagination', 'navigation'],
    defaultProps: {
      activeTab: 'overview',
    },
    controls: [
      {
        name: 'activeTab',
        label: 'Active Tab',
        type: 'enum',
        options: [
          { label: 'Overview', value: 'overview' },
          { label: 'Headers', value: 'headers' },
          { label: 'Logs', value: 'logs' },
        ],
        defaultValue: 'overview',
      },
    ],
    stories: [
      {
        id: 'default',
        name: 'Navigation Trio',
        description: 'Tabs, Breadcrumb, and Pagination responding to density.',
        props: { activeTab: 'overview' },
        codeSnippet: `<Tabs defaultValue="overview">\n  <TabsList><TabsTab value="overview">Overview</TabsTab></TabsList>\n</Tabs>`,
      },
    ],
    stateMatrix: [{ state: 'default', label: 'Default', propsPatch: {} }],
    docs: {
      useCases: ['Detail drawers', 'Page sub-views', 'Paginated tables'],
      limitations: ['Use OverflowBreadcrumb when deeply nested paths can overflow narrow panels.'],
      importPath: "import { Tabs, TabsList, TabsTab, TabsPanel } from '@/components/ui/tabs';",
      sourcePath: 'src/components/ui/tabs.tsx',
      dependencies: ['@base-ui/react'],
      license: 'MIT (coss ui)',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes: 'Arrow key navigation across tab list items.',
      developmentStatus: 'stable',
    },
    render: (props) => (
      <div className="space-y-4">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink href="#/overview">Desktop Tools</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>Network Diagnostics</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <Tabs defaultValue={String(props.activeTab ?? 'overview')}>
          <TabsList>
            <TabsTab value="overview">Overview</TabsTab>
            <TabsTab value="headers">Headers</TabsTab>
            <TabsTab value="logs">Logs</TabsTab>
          </TabsList>
          <TabsPanel value="overview">
            <p className="pt-2 text-(--dt-font-size-secondary) text-muted-foreground">
              Overview panel content bound to active density tokens.
            </p>
          </TabsPanel>
          <TabsPanel value="headers">
            <p className="pt-2 text-(--dt-font-size-secondary) text-muted-foreground">
              Structured headers preview.
            </p>
          </TabsPanel>
          <TabsPanel value="logs">
            <p className="pt-2 text-(--dt-font-size-secondary) text-muted-foreground">
              Log tail preview.
            </p>
          </TabsPanel>
        </Tabs>

        <Pagination className="justify-start">
          <PaginationContent>
            <PaginationItem>
              <PaginationPrevious href="#/devtools" />
            </PaginationItem>
            <PaginationItem>
              <PaginationLink isActive href="#/devtools">
                1
              </PaginationLink>
            </PaginationItem>
            <PaginationItem>
              <PaginationLink href="#/devtools">2</PaginationLink>
            </PaginationItem>
            <PaginationItem>
              <PaginationNext href="#/devtools" />
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      </div>
    ),
  },
  {
    id: 'overlays-suite',
    name: 'Dialog, DangerDialog, Popover, Menu, Tooltip & Drawer',
    category: 'overlays',
    description:
      'Portal-isolated overlays supporting focus trapping, Escape dismissal, and DangerDialog safety (Cancel focused by default, outside click disabled).',
    source: 'coss-ui',
    keywords: ['dialog', 'danger dialog', 'popover', 'menu', 'tooltip', 'drawer'],
    defaultProps: {
      dangerVariant: true,
    },
    controls: [
      { name: 'dangerVariant', label: 'DangerDialog Mode', type: 'boolean', defaultValue: true },
    ],
    stories: [
      {
        id: 'default',
        name: 'Interactive Overlays',
        description: 'All portals target the isolated PreviewSandbox container.',
        props: { dangerVariant: true },
        codeSnippet: `<DangerDialog open={open} onOpenChange={setOpen} title="Delete item?" onConfirm={handleConfirm} />`,
      },
    ],
    stateMatrix: [{ state: 'closed', label: 'Triggers Ready', propsPatch: {} }],
    docs: {
      useCases: [
        'Destructive confirmation (DangerDialog)',
        'Inspector/Detail drawers',
        'Context action menus',
      ],
      limitations: [
        'Always pass portalContainer inside isolated previews so density/theme tokens inherit.',
      ],
      importPath: "import { DangerDialog } from '@/components/ui/confirm-dialog';",
      sourcePath: 'src/components/ui/confirm-dialog.tsx',
      dependencies: ['@base-ui/react'],
      license: 'MIT (coss ui)',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes:
        'DangerDialog focuses Cancel automatically and disables backdrop dismiss.',
      developmentStatus: 'stable',
    },
    render: (props, ctx) => (
      <TooltipProvider>
        <div className="flex flex-wrap items-center gap-2">
          <Dialog>
            <DialogTrigger render={<Button size="sm" variant="outline" />}>
              Open Dialog
            </DialogTrigger>
            <DialogPopup
              portalProps={ctx.portalContainer ? { container: ctx.portalContainer } : undefined}
            >
              <DialogHeader>
                <DialogTitle>Scoped Sandbox Dialog</DialogTitle>
                <DialogDescription>
                  Portaled directly inside the isolated Component Lab sandbox container.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button variant="outline" />}>Close</DialogClose>
              </DialogFooter>
            </DialogPopup>
          </Dialog>

          <Popover>
            <PopoverTrigger render={<Button size="sm" variant="outline" />}>Popover</PopoverTrigger>
            <PopoverPopup
              portalProps={ctx.portalContainer ? { container: ctx.portalContainer } : undefined}
            >
              <p className="text-(--dt-font-size-secondary)">Scoped popover content.</p>
            </PopoverPopup>
          </Popover>

          <Menu>
            <MenuTrigger render={<Button size="sm" variant="outline" />}>Menu</MenuTrigger>
            <MenuPopup
              portalProps={ctx.portalContainer ? { container: ctx.portalContainer } : undefined}
            >
              <MenuItem>Inspect Item</MenuItem>
              <MenuItem>Copy Endpoint</MenuItem>
              <MenuSeparator />
              <MenuItem variant="destructive">Stop Service</MenuItem>
            </MenuPopup>
          </Menu>

          <Tooltip>
            <TooltipTrigger render={<Button size="sm" variant="ghost" />}>
              Hover Tooltip
            </TooltipTrigger>
            <TooltipPopup
              portalProps={ctx.portalContainer ? { container: ctx.portalContainer } : undefined}
            >
              Accessible tooltip text
            </TooltipPopup>
          </Tooltip>

          <Drawer>
            <DrawerTrigger render={<Button size="sm" variant="outline" />}>
              Open Drawer
            </DrawerTrigger>
            <DrawerPopup
              position="right"
              portalProps={ctx.portalContainer ? { container: ctx.portalContainer } : undefined}
            >
              <DrawerHeader>
                <DrawerTitle>Scoped Drawer</DrawerTitle>
                <DrawerDescription>Inherits sandbox density and theme.</DrawerDescription>
              </DrawerHeader>
              <DrawerPanel>
                <p className="text-(--dt-font-size-secondary) text-muted-foreground">
                  Drawer body content.
                </p>
              </DrawerPanel>
              <DrawerFooter>
                <DrawerClose render={<Button variant="outline" />}>Close</DrawerClose>
              </DrawerFooter>
            </DrawerPopup>
          </Drawer>

          {props.dangerVariant ? (
            <ConfirmDialog
              open={false}
              title="Danger"
              variant="danger"
              onConfirm={() => {}}
              onOpenChange={() => {}}
            />
          ) : (
            <DangerDialog
              open={false}
              title="Danger"
              onConfirm={() => {}}
              onOpenChange={() => {}}
            />
          )}
        </div>
      </TooltipProvider>
    ),
  },
  {
    id: 'layout-containers',
    name: 'Panel, Card, Accordion & ScrollArea',
    category: 'layout',
    description:
      'Flat desktop Panel containers, structured Cards, collapsible Accordions, and styled ScrollArea.',
    source: 'coss-ui',
    keywords: ['panel', 'card', 'accordion', 'scrollarea', 'layout'],
    defaultProps: {
      showBorder: true,
    },
    controls: [{ name: 'showBorder', label: 'Card Border', type: 'boolean', defaultValue: true }],
    stories: [
      {
        id: 'default',
        name: 'Desktop Containers',
        description: 'Demonstrates flat Panel preference over heavy nested cards.',
        props: { showBorder: true },
        codeSnippet: `<Panel className="p-4">Flat desktop surface</Panel>`,
      },
    ],
    stateMatrix: [{ state: 'default', label: 'Expanded / Ready', propsPatch: {} }],
    docs: {
      useCases: [
        'Settings sections (Panel)',
        'Summary blocks (Card)',
        'FAQ/Diagnostic sections (Accordion)',
      ],
      limitations: ['Avoid stacking cards inside cards inside cards.'],
      importPath: "import { Panel } from '@/components/ui/panel';",
      sourcePath: 'src/components/ui/panel.tsx',
      dependencies: ['@base-ui/react'],
      license: 'MIT',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes: 'Accordion exposes aria-expanded state automatically.',
      developmentStatus: 'stable',
    },
    render: (props) => (
      <div className="grid max-w-2xl grid-cols-1 gap-3 md:grid-cols-2">
        <Panel className={cn('p-3', !props.showBorder && 'border-transparent')}>
          <div className="font-medium text-(--dt-font-size-body)">Flat Desktop Panel</div>
          <p className="mt-1 text-(--dt-font-size-caption) text-muted-foreground">
            Preferred container for toolbars, inspectors, and high-density data panes.
          </p>
        </Panel>
        <Card className={cn(!props.showBorder && 'border-transparent')}>
          <CardHeader>
            <CardTitle>Structured Card</CardTitle>
            <CardDescription>Balanced surface step and Fluent 1px stroke.</CardDescription>
          </CardHeader>
          <CardPanel>
            <Accordion defaultValue={['item-1']}>
              <AccordionItem value="item-1">
                <AccordionTrigger>Accordion Details</AccordionTrigger>
                <AccordionPanel>
                  <ScrollArea className="h-14 text-(--dt-font-size-caption) text-muted-foreground">
                    Scrollable container content without coarse system scrollbars.
                  </ScrollArea>
                </AccordionPanel>
              </AccordionItem>
            </Accordion>
          </CardPanel>
        </Card>
      </div>
    ),
  },
  {
    id: 'data-display-suite',
    name: 'Table, List, Badge, MetricCard & KeyValueList',
    category: 'data-display',
    description:
      'Tabular data views with dt-tabular alignment, MetricCard trend indicators, KeyValueList inspector pairs, and semantic Badges.',
    source: 'desktop-tools',
    keywords: ['table', 'list', 'badge', 'metric', 'key value', 'empty state'],
    defaultProps: {
      showEmpty: false,
      trend: 'up',
    },
    controls: [
      { name: 'showEmpty', label: 'Empty State', type: 'boolean', defaultValue: false },
      {
        name: 'trend',
        label: 'Metric Trend',
        type: 'enum',
        options: [
          { label: 'Up', value: 'up' },
          { label: 'Down', value: 'down' },
          { label: 'Neutral', value: 'neutral' },
        ],
        defaultValue: 'up',
      },
    ],
    stories: [
      {
        id: 'default',
        name: 'Data Display Set',
        description: 'Sample non-fake component fixture preview.',
        props: { showEmpty: false, trend: 'up' },
        codeSnippet: `<MetricCard label="Throughput" value="124.8 MB/s" delta="+12%" trend="up" />`,
      },
      {
        id: 'empty',
        name: 'Empty State',
        description: 'Clean empty-state placeholder.',
        props: { showEmpty: true },
        codeSnippet: `<EmptyState title="No records" description="Run a scan to populate items." />`,
      },
    ],
    stateMatrix: [
      { state: 'populated', label: 'Populated', propsPatch: { showEmpty: false } },
      { state: 'empty', label: 'Empty', propsPatch: { showEmpty: true } },
    ],
    docs: {
      useCases: ['Inspector property grids', 'Metric summaries', 'Compact desktop tables'],
      limitations: [
        'Values shown in Lab are explicit fixture examples, never real system telemetry.',
      ],
      importPath:
        "import { MetricCard, KeyValueList, EmptyState } from '@/components/data-display';",
      sourcePath: 'src/components/data-display/MetricCard.tsx',
      dependencies: ['lucide-react'],
      license: 'MIT',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes: 'Uses icons alongside color for MetricCard trends and semantic Badges.',
      developmentStatus: 'stable',
    },
    render: (props) =>
      props.showEmpty ? (
        <EmptyState
          action={
            <Button size="xs" variant="outline">
              <Plus className="size-3.5" />
              Add Sample Rule
            </Button>
          }
          description="Fixture preview for empty state layout."
          title="No items matched"
        />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <MetricCard
              delta="+8.4%"
              icon={<Activity className="size-4" />}
              label="Sample Metric (Fixture)"
              subtitle="Fixture preview only"
              trend={(props.trend as 'up' | 'down' | 'neutral') ?? 'up'}
              value="42.6 ms"
            />
            <KeyValueList
              items={[
                { key: 'Protocol', value: 'HTTP/2', mono: true },
                { key: 'Fixture Endpoint', value: '127.0.0.1:8080', mono: true },
              ]}
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Badge variant="default">Default</Badge>
            <Badge variant="info">Info</Badge>
            <Badge variant="success">Success</Badge>
            <Badge variant="warning">Warning</Badge>
            <Badge variant="error">Error</Badge>
            <ShortcutLabel keys="Ctrl+Shift+P" />
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Sample Item</TableHead>
                <TableHead>Address</TableHead>
                <TableHead>State</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="font-medium">fixture-worker</TableCell>
                <TableCell className="font-mono dt-tabular">127.0.0.1:9000</TableCell>
                <TableCell>
                  <Badge size="sm" variant="success">
                    Ready
                  </Badge>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>

          <List>
            <ListItem
              description="Sample structured list entry"
              title="List Row Fixture"
              trailing="v1"
            />
          </List>
        </div>
      ),
  },
  {
    id: 'feedback-suite',
    name: 'Alert, Banner, Progress, Skeleton & States',
    category: 'feedback',
    description:
      'Accessible feedback primitives for info/success/warning/error states, determinate/indeterminate progress, loading, and error retry.',
    source: 'desktop-tools',
    keywords: ['alert', 'banner', 'progress', 'spinner', 'skeleton', 'error state', 'loading'],
    defaultProps: {
      variant: 'info',
      progress: 68,
    },
    controls: [
      {
        name: 'variant',
        label: 'Variant',
        type: 'enum',
        options: [
          { label: 'Info', value: 'info' },
          { label: 'Success', value: 'success' },
          { label: 'Warning', value: 'warning' },
          { label: 'Error', value: 'error' },
        ],
        defaultValue: 'info',
      },
      {
        name: 'progress',
        label: 'Progress (%)',
        type: 'slider',
        min: 0,
        max: 100,
        step: 1,
        defaultValue: 68,
      },
    ],
    stories: [
      {
        id: 'default',
        name: 'Feedback Suite',
        description: 'Alert, Banner, Progress, CircularProgress, Spinner, and Skeleton.',
        props: { variant: 'info', progress: 68 },
        codeSnippet: `<Banner variant="info" title="Notice" description="Background sync ready." />`,
      },
      {
        id: 'error-loading',
        name: 'Loading & Error States',
        description: 'Async loading and retryable ErrorState.',
        props: { variant: 'error' },
        codeSnippet: `<ErrorState message="IPC timeout" onRetry={retry} />`,
      },
    ],
    stateMatrix: [
      { state: 'info', label: 'Info', propsPatch: { variant: 'info' } },
      { state: 'success', label: 'Success', propsPatch: { variant: 'success' } },
      { state: 'warning', label: 'Warning', propsPatch: { variant: 'warning' } },
      { state: 'error', label: 'Error', propsPatch: { variant: 'error' } },
    ],
    docs: {
      useCases: ['Inline alerts', 'Background task progress', 'Retryable error boundaries'],
      limitations: ['Never create secondary ToastProvider containers; dispatch via toastManager.'],
      importPath:
        "import { Banner, CircularProgress, ErrorState, LoadingState } from '@/components/feedback';",
      sourcePath: 'src/components/feedback/Banner.tsx',
      dependencies: ['lucide-react', '@base-ui/react'],
      license: 'MIT',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes: 'Uses semantic icons + status roles alongside colors.',
      developmentStatus: 'stable',
    },
    render: (props) => {
      const variant = (props.variant as 'info' | 'success' | 'warning' | 'error') ?? 'info';
      const pct = Number(props.progress ?? 68);
      return (
        <div className="space-y-3">
          <Banner
            description="Semantic banner supporting info, success, warning, error, and offline variants."
            title="Unified Feedback Banner"
            variant={variant}
          />
          <Alert variant={variant}>
            <AlertTitle>Inline Alert ({variant})</AlertTitle>
            <AlertDescription>Respects theme contrast and density padding.</AlertDescription>
          </Alert>
          <div className="flex items-center gap-4">
            <Progress className="flex-1" value={pct}>
              <ProgressTrack>
                <ProgressIndicator style={{ width: `${pct}%` }} />
              </ProgressTrack>
            </Progress>
            <CircularProgress showValue size={38} value={pct} />
            <Spinner className="size-4" />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <LoadingState inline label="Loading fixture..." />
            <ErrorState description="Sample recoverable error" onRetry={() => {}} />
          </div>
          <Skeleton className="h-6 w-2/3" />
        </div>
      );
    },
  },
  {
    id: 'desktop-hotkey-recorder',
    name: 'HotkeyRecorder',
    category: 'desktop',
    description:
      'Focused key-combination recorder with modifier detection, IME protection, Windows reserved validation, and automatic listener teardown.',
    source: 'desktop-tools',
    keywords: ['hotkey', 'shortcut', 'recorder', 'keyboard'],
    defaultProps: {
      scope: 'application',
      disabled: false,
    },
    controls: [
      {
        name: 'scope',
        label: 'Shortcut Scope',
        type: 'enum',
        options: [
          { label: 'Global', value: 'global' },
          { label: 'Application', value: 'application' },
          { label: 'Context', value: 'context' },
        ],
        defaultValue: 'application',
      },
      { name: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
    ],
    stories: [
      {
        id: 'default',
        name: 'Interactive Recorder',
        description: 'Does not mutate persisted app shortcuts.',
        props: { scope: 'application', disabled: false },
        codeSnippet: `<HotkeyRecorder scope="application" value="Ctrl+Shift+K" onCapture={setValue} />`,
      },
    ],
    stateMatrix: [
      { state: 'default', label: 'Ready', propsPatch: { disabled: false } },
      { state: 'disabled', label: 'Disabled', propsPatch: { disabled: true } },
    ],
    docs: {
      useCases: ['Settings Center shortcut remapping', 'Developer shortcut testing'],
      limitations: ['Does not leave background global key loggers active when idle.'],
      importPath: "import { HotkeyRecorder } from '@/components/shortcuts';",
      sourcePath: 'src/components/shortcuts/HotkeyRecorder.tsx',
      dependencies: ['lucide-react'],
      license: 'MIT',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes: 'Esc cancels recording; blur automatically releases capture listeners.',
      developmentStatus: 'stable',
    },
    render: (props) => (
      <HotkeyRecorder
        defaultAccelerator="Ctrl+Shift+Y"
        disabled={Boolean(props.disabled)}
        scope={(props.scope as 'global' | 'application' | 'context') ?? 'application'}
        value="Ctrl+Shift+Y"
        onCapture={() => {}}
      />
    ),
  },
  {
    id: 'effects-and-icons',
    name: 'GlassPanel, GlassIcon, AnimatedIcon & AnimatedNumber',
    category: 'effects-icons',
    description:
      'Material-aware GlassPanel paired with GlassIcon, StatusIcon, AnimatedIcon, and tabular AnimatedNumber.',
    source: 'desktop-tools',
    keywords: ['glass', 'material', 'icon', 'motion', 'animated number'],
    defaultProps: {
      numberValue: 1280,
      status: 'connected',
    },
    controls: [
      {
        name: 'numberValue',
        label: 'Numeric Value',
        type: 'number',
        min: 0,
        max: 99999,
        step: 10,
        defaultValue: 1280,
      },
      {
        name: 'status',
        label: 'StatusIcon State',
        type: 'select',
        options: [
          { label: 'connected', value: 'connected' },
          { label: 'running', value: 'running' },
          { label: 'warning', value: 'warning' },
          { label: 'error', value: 'error' },
        ],
        defaultValue: 'connected',
      },
    ],
    stories: [
      {
        id: 'default',
        name: 'Material & Icon Showcase',
        description: 'Responds immediately to Sandbox Material & Motion overrides.',
        props: { numberValue: 1280, status: 'connected' },
        codeSnippet: `<GlassPanel className="p-4">\n  <GlassIcon icon={Search} />\n  <AnimatedNumber value={1280} />\n</GlassPanel>`,
      },
    ],
    stateMatrix: [
      { state: 'connected', label: 'Connected', propsPatch: { status: 'connected' } },
      { state: 'error', label: 'Error', propsPatch: { status: 'error' } },
    ],
    docs: {
      useCases: ['Floating toolbars and overlays (GlassPanel)', 'Module entries (GlassIcon)'],
      limitations: [
        'Never use AnimatedNumber for discrete identifiers like PIDs, ports, or HTTP codes.',
      ],
      importPath: "import { GlassPanel } from '@/components/effects';",
      sourcePath: 'src/components/effects/glass/GlassPanel.tsx',
      dependencies: ['motion/react', 'lucide-react'],
      license: 'MIT',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes:
        'Degrades automatically from GLSL to CSS Glass to Solid under High Contrast.',
      developmentStatus: 'stable',
    },
    render: (props) => (
      <GlassPanel className="flex flex-wrap items-center gap-4 p-4">
        <GlassIcon name="launcher" size="lg" />
        <AnimatedIcon icon={RefreshCw} preset="refresh" trigger="hover" />
        <StatusIcon
          showLabel
          status={(props.status as 'connected' | 'running' | 'warning' | 'error') ?? 'connected'}
        />
        <span className="font-mono text-lg font-semibold dt-tabular">
          <AnimatedNumber value={Number(props.numberValue ?? 1280)} />
        </span>
      </GlassPanel>
    ),
  },
  {
    id: 'data-grid-suite',
    name: 'DataGrid, FilterBar & PropertyGrid',
    category: 'data-display',
    description:
      'TanStack Table v8 + TanStack Virtual high-density grid with sticky header, column pinning/visibility, FilterBar, and availability-aware PropertyGrid.',
    source: 'desktop-tools',
    keywords: ['data grid', 'tanstack table', 'virtual', 'filter bar', 'property grid'],
    defaultProps: {
      loading: false,
      empty: false,
      search: '',
    },
    controls: [
      { name: 'loading', label: 'Loading State', type: 'boolean', defaultValue: false },
      { name: 'empty', label: 'Empty State', type: 'boolean', defaultValue: false },
      { name: 'search', label: 'Fixture Filter', type: 'string', defaultValue: '' },
    ],
    stories: [
      {
        id: 'default',
        name: 'Virtual Grid & Property Inspector (Fixture)',
        description: 'Uses synthetic test fixtures only (never live system telemetry).',
        props: { loading: false, empty: false, search: '' },
        codeSnippet: `<DataGrid data={rows} columns={columns} getRowId={(r) => r.id} />`,
      },
    ],
    stateMatrix: [
      { state: 'ready', label: 'Ready', propsPatch: { loading: false, empty: false } },
      { state: 'loading', label: 'Loading', propsPatch: { loading: true, empty: false } },
      { state: 'empty', label: 'Empty', propsPatch: { loading: false, empty: true } },
    ],
    docs: {
      useCases: [
        'Ports & Processes lists, socket endpoints, and SCM services (TASK-015)',
        'Future tunnel, clipboard, and API tables (TASK-016+)',
      ],
      limitations: [
        'Values displayed in Component Lab are static fixture entries, never real host processes.',
      ],
      importPath:
        "import { DataGrid, FilterBar, PropertyGrid, TableToolbar } from '@/components/data-display';",
      sourcePath: 'src/components/data-display/data-grid/DataGrid.tsx',
      dependencies: ['@tanstack/react-table', '@tanstack/react-virtual'],
      license: 'MIT',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes:
        'Supports keyboard row navigation, ARIA headers, focus rings, and non-color availability badges.',
      developmentStatus: 'stable',
    },
    render: (props) => {
      const fixtureRows = props.empty
        ? []
        : [
            {
              id: '1',
              name: 'fixture-api-dev',
              pid: '9042',
              endpoint: '127.0.0.1:18080',
              status: 'available',
            },
            {
              id: '2',
              name: 'fixture-proxy',
              pid: '9110',
              endpoint: '127.0.0.1:19000',
              status: 'sampling',
            },
          ].filter((r) => {
            const q = String(props.search ?? '')
              .trim()
              .toLowerCase();
            return !q || r.name.toLowerCase().includes(q) || r.endpoint.includes(q);
          });

      return (
        <div className="space-y-3">
          <TableToolbar
            countText={`${fixtureRows.length} fixture rows`}
            searchSlot={
              <FilterBar
                onSearchChange={() => {}}
                searchPlaceholder="Fixture filter..."
                searchValue={String(props.search ?? '')}
              />
            }
          />
          <DataGrid
            className="h-44"
            columns={[
              { id: 'name', accessorKey: 'name', header: 'Fixture Service', size: 150 },
              { id: 'pid', accessorKey: 'pid', header: 'Sample ID', size: 90 },
              { id: 'endpoint', accessorKey: 'endpoint', header: 'Endpoint', size: 150 },
            ]}
            data={fixtureRows}
            emptyDescription="Toggle Empty State off to preview fixture rows."
            emptyTitle="No fixture rows"
            getRowId={(r) => r.id}
            loading={Boolean(props.loading)}
          />
          <PropertyGrid
            rows={[
              { id: 'f1', label: 'Fixture Target', value: 'fixture-api-dev', mono: true },
              { id: 'f2', label: 'Protected Field', availability: 'permissionDenied' },
              { id: 'f3', label: 'First Sample', availability: 'sampling' },
            ]}
          />
        </div>
      );
    },
  },
  {
    id: 'monitor-charts',
    name: 'RealtimeChart, Gauge & Sparkline',
    category: 'data-display',
    description:
      'Tree-shaken ECharts visualizations with Design Token theme/density adapters, ResizeObserver, Reduced Motion, and explicit sample fixtures.',
    source: 'desktop-tools',
    keywords: ['chart', 'echarts', 'gauge', 'sparkline', 'realtime', 'monitor'],
    defaultProps: {
      gaugeValue: 64,
      showArea: true,
      enableZoom: false,
    },
    controls: [
      { name: 'gaugeValue', label: 'Fixture Gauge %', type: 'number', defaultValue: 64 },
      { name: 'showArea', label: 'Fill Area', type: 'boolean', defaultValue: true },
      { name: 'enableZoom', label: 'DataZoom Slider', type: 'boolean', defaultValue: false },
    ],
    stories: [
      {
        id: 'default',
        name: 'Telemetry Fixtures',
        description:
          'Demonstrates RealtimeChart, ResourceGauge, Sparkline, and CoreUsageGrid using explicit static fixtures.',
        props: { gaugeValue: 64, showArea: true, enableZoom: false },
        codeSnippet: `<RealtimeChart labels={labels} series={[{ id: 'cpu', name: 'Fixture CPU', data, area: true }]} />`,
      },
    ],
    stateMatrix: [
      { state: 'normal', label: 'Nominal Load', propsPatch: { gaugeValue: 42 } },
      { state: 'warning', label: 'Warning Load', propsPatch: { gaugeValue: 82 } },
      { state: 'critical', label: 'Critical Load', propsPatch: { gaugeValue: 95 } },
    ],
    docs: {
      useCases: [
        'Real-time CPU/GPU/Memory/Network curves',
        'Compact overview sparklines and gauges',
      ],
      limitations: [
        'Uses explicit fixture arrays in Component Lab; live telemetry runs in /monitor.',
      ],
      importPath:
        "import { RealtimeChart, ResourceGauge, Sparkline, CoreUsageGrid } from '@/components/charts';",
      sourcePath: 'src/components/charts/RealtimeChart.tsx',
      dependencies: ['echarts', '@/design-system/themes', '@/design-system/density'],
      license: 'Apache-2.0 (ECharts)',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes:
        'Includes tabular numeric tooltips and Reduced Motion toggle disabling animations.',
      developmentStatus: 'stable',
    },
    render: (props) => {
      const fixtureLabels = ['00:01', '00:02', '00:03', '00:04', '00:05', '00:06', '00:07'];
      const fixtureCpu = [28, 34, 49, 64, 58, 72, Number(props.gaugeValue ?? 64)];
      const fixtureMem = [51, 52, 53, 55, 54, 56, 57];
      return (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-4">
            <ResourceGauge value={Number(props.gaugeValue ?? 64)} label="Fixture CPU" size={116} />
            <div className="min-w-44 flex-1">
              <Sparkline values={fixtureCpu} max={100} height={44} />
            </div>
          </div>
          <RealtimeChart
            labels={fixtureLabels}
            height={170}
            min={0}
            max={100}
            unit="%"
            enableZoom={Boolean(props.enableZoom)}
            series={[
              {
                id: 'fix-cpu',
                name: 'Fixture CPU',
                data: fixtureCpu,
                area: Boolean(props.showArea),
              },
              { id: 'fix-mem', name: 'Fixture Mem', data: fixtureMem },
            ]}
          />
          <CoreUsageGrid perCorePercent={[24, 48, 66, Number(props.gaugeValue ?? 64)]} />
        </div>
      );
    },
  },
  {
    id: 'monaco-config-editor',
    name: 'ConfigEditor & ConfigDiffViewer',
    category: 'data-display',
    description:
      'Local-bundled Monaco Editor and Diff Viewer with TOML/YAML/JSON/INI highlighting, theme/density/locale adapters, and diagnostic markers.',
    source: 'desktop-tools',
    keywords: ['monaco', 'editor', 'diff', 'toml', 'yaml', 'json', 'config', 'frp'],
    defaultProps: {
      language: 'toml',
      readOnly: false,
      showDiff: false,
    },
    controls: [
      {
        name: 'language',
        label: 'Language',
        type: 'enum',
        options: [
          { value: 'toml', label: 'TOML' },
          { value: 'yaml', label: 'YAML' },
          { value: 'json', label: 'JSON' },
        ],
        defaultValue: 'toml',
      },
      { name: 'readOnly', label: 'Read Only', type: 'boolean', defaultValue: false },
      { name: 'showDiff', label: 'Show Diff Mode', type: 'boolean', defaultValue: false },
    ],
    stories: [
      {
        id: 'default',
        name: 'FRP Config Fixture',
        description:
          'Demonstrates local Monaco TOML highlighting with redacted credential placeholder.',
        props: { language: 'toml', readOnly: false, showDiff: false },
        codeSnippet: `<ConfigEditor language="toml" value={tomlSource} />`,
      },
    ],
    stateMatrix: [
      { state: 'normal', label: 'Editable TOML', propsPatch: { readOnly: false, showDiff: false } },
      {
        state: 'readonly',
        label: 'Read-only Mode',
        propsPatch: { readOnly: true, showDiff: false },
      },
      { state: 'diff', label: 'Side-by-side Diff', propsPatch: { showDiff: true } },
    ],
    docs: {
      useCases: [
        'FRP profile source editing and validation markers',
        'Configuration history diff review',
      ],
      limitations: [
        'Uses synthetic fixture strings in Component Lab; never executes real FRPC binaries.',
      ],
      importPath: "import { ConfigEditor, ConfigDiffViewer } from '@/components/editors';",
      sourcePath: 'src/components/editors/ConfigEditor.tsx',
      dependencies: ['monaco-editor', '@/design-system/themes', '@/design-system/density'],
      license: 'MIT (Monaco Editor)',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes:
        'Keyboard navigation via Monaco built-in shortcuts; theme syncs with High Contrast.',
      developmentStatus: 'stable',
    },
    render: (props) => {
      const sampleToml = `# Component Lab Fixture\nserverAddr = "frp.fixture.local"\nserverPort = 7000\nauth.method = "token"\nauth.token = "<SECRET_REF:fixture_tok>"\n\n[[proxies]]\nname = "ssh-fixture"\ntype = "stcp"\nlocalIP = "127.0.0.1"\nlocalPort = 22\n`;
      const modifiedToml = sampleToml.replace('7000', '7443');
      const lang = (props.language as 'toml' | 'yaml' | 'json') ?? 'toml';
      return props.showDiff ? (
        <ConfigDiffViewer
          original={sampleToml}
          modified={modifiedToml}
          language={lang}
          height={240}
        />
      ) : (
        <ConfigEditor
          title="Fixture Config"
          value={sampleToml}
          language={lang}
          readOnly={Boolean(props.readOnly)}
          height={240}
        />
      );
    },
  },
  {
    id: 'virtual-log-stream',
    name: 'LogStream',
    category: 'data-display',
    description:
      'Virtualized log viewer with level filtering, safe regex search, auto-scroll lock, and redacted diagnostic badges.',
    source: 'desktop-tools',
    keywords: ['logs', 'stream', 'virtual', 'regex', 'frp', 'diagnostics'],
    defaultProps: {
      entryCount: 40,
    },
    controls: [{ name: 'entryCount', label: 'Fixture Entries', type: 'number', defaultValue: 40 }],
    stories: [
      {
        id: 'default',
        name: 'Redacted Stream Fixture',
        description: 'Demonstrates high-volume log virtualization with explicit static fixtures.',
        props: { entryCount: 40 },
        codeSnippet: `<LogStream entries={logEntries} height={260} />`,
      },
    ],
    stateMatrix: [
      { state: 'normal', label: 'Streaming Fixture', propsPatch: { entryCount: 40 } },
      { state: 'empty', label: 'Empty State', propsPatch: { entryCount: 0 } },
    ],
    docs: {
      useCases: ['Real-time FRPC stdout/stderr tailing', 'Diagnostic audit streams'],
      limitations: ['Uses static synthetic fixtures inside Component Lab.'],
      importPath: "import { LogStream } from '@/components/logs';",
      sourcePath: 'src/components/logs/LogStream.tsx',
      dependencies: ['@tanstack/react-virtual', 'lucide-react'],
      license: 'MIT',
      themeAware: true,
      densityAware: true,
      i18nAware: true,
      accessibilityNotes: 'Explicit text badges alongside icons; never relies solely on color.',
      developmentStatus: 'stable',
    },
    render: (props) => {
      const count = Math.max(0, Math.min(200, Number(props.entryCount ?? 40)));
      const now = 1_765_780_000_000;
      const items = Array.from({ length: count }, (_, idx) => ({
        id: idx + 1,
        tsMs: now + idx * 1000,
        level: idx % 9 === 0 ? 'error' : idx % 5 === 0 ? 'warn' : 'info',
        source: 'fixture',
        tag: idx % 3 === 0 ? 'ssh-fixture' : 'frpc',
        message:
          idx % 9 === 0
            ? 'login to server failed: auth.token = "[REDACTED]" (fixture error)'
            : `[I] [control.go] fixture log entry #${idx + 1} proxy registered`,
        hintLabel: idx % 9 === 0 ? 'Auth Token Mismatch' : null,
      }));
      return <LogStream entries={items} height={260} />;
    },
  },
];

const dynamicComponents: ComponentRegistryEntry[] = [...INITIAL_COMPONENTS];

export function registerLabComponent(entry: ComponentRegistryEntry): () => void {
  const existingIndex = dynamicComponents.findIndex((item) => item.id === entry.id);
  if (existingIndex >= 0) {
    dynamicComponents[existingIndex] = entry;
  } else {
    dynamicComponents.push(entry);
  }
  return () => {
    const idx = dynamicComponents.findIndex((item) => item.id === entry.id);
    if (idx >= 0) {
      dynamicComponents.splice(idx, 1);
    }
  };
}

export function getRegisteredLabComponents(): readonly ComponentRegistryEntry[] {
  return dynamicComponents;
}

export function findLabComponentById(id: string): ComponentRegistryEntry | undefined {
  return dynamicComponents.find((c) => c.id === id);
}

export const DEVL_GALLERY_ITEMS: readonly DevlGalleryItem[] = [
  {
    id: 'devl-split-button',
    name: 'Split Button',
    officialUrl: 'https://devl.dev/components/split-button',
    sourcePath: 'src/components/devl/split-button.tsx',
    installCmd: 'pnpm dlx shadcn@latest add @devl/split-button',
    purpose: 'Combines primary execution with remembered dropdown variants and spinner feedback.',
    adaptersDone: 'Adapted to --dt-control-h-* density tokens, i18n, and useReducedMotion.',
    dependencies: ['motion/react', 'lucide-react', '@coss/button', '@coss/menu'],
    limitations: 'Keep menu items concise (2–5 actions).',
    usedInModules: ['Common UI', 'Component Lab'],
    installed: true,
    license: 'MIT',
    labComponentId: 'split-button',
  },
  {
    id: 'devl-status-pill',
    name: 'Status Pill',
    officialUrl: 'https://devl.dev/components/status-pill',
    sourcePath: 'src/components/devl/status-pill.tsx',
    installCmd: 'pnpm dlx shadcn@latest add @devl/status-pill',
    purpose: 'Animated multi-phase status pill with smooth width transitions.',
    adaptersDone: 'Adapted to Density tokens, Reduced Motion, and i18n doneLabel fallback.',
    dependencies: ['motion/react'],
    limitations: 'Do not place looping pills on every row of large tables.',
    usedInModules: ['Common UI', 'Component Lab'],
    installed: true,
    license: 'MIT',
    labComponentId: 'status-pill',
  },
  {
    id: 'devl-overflow-breadcrumb',
    name: 'Overflow Breadcrumb',
    officialUrl: 'https://devl.dev/components/overflow-breadcrumb',
    sourcePath: 'src/components/devl/overflow-breadcrumb.tsx',
    installCmd: 'pnpm dlx shadcn@latest add @devl/overflow-breadcrumb',
    purpose: 'Collapses intermediate breadcrumbs cleanly inside narrow windows.',
    adaptersDone: 'Adapted to Density tokens and i18n overflow aria labels.',
    dependencies: ['motion/react', 'lucide-react', '@coss/menu'],
    limitations: 'Requires measurable horizontal container width.',
    usedInModules: ['Common UI', 'Component Lab'],
    installed: true,
    license: 'MIT',
    labComponentId: 'overflow-breadcrumb',
  },
  {
    id: 'devl-colour-field',
    name: 'Colour Field',
    officialUrl: 'https://devl.dev/components/colour-field',
    sourcePath: 'src/components/devl/colour-field.tsx',
    installCmd: 'pnpm dlx shadcn@latest add @devl/colour-field',
    purpose: 'OKLCH & Hex color selector with gamut detection and WCAG contrast readout.',
    adaptersDone: 'Adapted to Design Tokens, Density tokens, and i18n.',
    dependencies: ['motion/react', 'lucide-react', '@coss/button'],
    limitations: 'Canvas pointer picking relies on modern PointerEvent capture.',
    usedInModules: ['Theme Studio', 'Component Lab'],
    installed: true,
    license: 'MIT',
    labComponentId: 'colour-field',
  },
  {
    id: 'devl-filter-bar',
    name: 'Filter Bar (Candidate)',
    officialUrl: 'https://devl.dev/components/filter-bar',
    sourcePath: 'Not installed yet (Candidate)',
    installCmd: 'pnpm dlx shadcn@latest add @devl/filter-bar',
    purpose: 'Structured multi-facet table filtering scheduled for business data modules.',
    adaptersDone: 'Cataloged in docs/standards/devl-catalog.md.',
    dependencies: ['@qnot/core', '@qnot/react', 'motion'],
    limitations: 'Deferred until TASK-015+ business module implementation.',
    usedInModules: ['Planned: process, frp, clipboard'],
    installed: false,
    license: 'MIT',
  },
  {
    id: 'devl-request-builder',
    name: 'Request Builder (Candidate)',
    officialUrl: 'https://devl.dev/components/request-builder',
    sourcePath: 'Not installed yet (Candidate)',
    installCmd: 'pnpm dlx shadcn@latest add @devl/request-builder',
    purpose: 'HTTP/WebSocket request composer planned for API Debugger.',
    adaptersDone: 'Cataloged in docs/standards/devl-catalog.md.',
    dependencies: ['lucide-react', 'motion'],
    limitations: 'Deferred until TASK-018 API Debugger.',
    usedInModules: ['Planned: api'],
    installed: false,
    license: 'MIT',
  },
];

export const PLANNED_FUTURE_COMPONENTS: readonly PlannedComponentNote[] = [
  {
    name: 'RequestBuilder & JsonExplorer',
    category: 'API Debugger',
    targetTask: 'TASK-018',
    reason: 'Structured HTTP/WebSocket debugging UI lands with API Debugger.',
  },
  {
    name: 'ClipboardItem & ContentPreview',
    category: 'Clipboard History',
    targetTask: 'TASK-019',
    reason: 'Clipboard rich preview lands with Clipboard History.',
  },
  {
    name: 'SearchResult & MatchHighlight',
    category: 'Global Search',
    targetTask: 'TASK-020',
    reason: 'Global file & launcher search results land with Global Search.',
  },
  {
    name: 'CaptureToolbar & AnnotationCanvas',
    category: 'Screenshot & Recording',
    targetTask: 'TASK-021',
    reason: 'Konva annotation canvas and capture controls land with Screenshot & Recording.',
  },
];
