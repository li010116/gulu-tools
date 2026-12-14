import {
  Activity,
  Bold,
  ChevronRight,
  Download,
  FileCode2,
  FolderTree,
  Italic,
  Layers,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CopyableText,
  EmptyState,
  KeyValueList,
  List,
  ListItem,
  MetricCard,
  NoResults,
  Tag,
  TruncatedText,
} from '@/components/data-display';
import { ShortcutLabel } from '@/components/desktop';
import { ColourField } from '@/components/devl/colour-field';
import { OverflowBreadcrumb, type Crumb } from '@/components/devl/overflow-breadcrumb';
import { SplitButton, type SplitAction } from '@/components/devl/split-button';
import { StatusPill } from '@/components/devl/status-pill';
import {
  Banner,
  CircularProgress,
  ErrorState,
  InlineMessage,
  LoadingState,
  RetryPanel,
} from '@/components/feedback';
import {
  Accordion,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Avatar, AvatarFallback, AvatarGroup } from '@/components/ui/avatar';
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
import { Checkbox } from '@/components/ui/checkbox';
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
} from '@/components/ui/combobox';
import { ConfirmDialog, DangerDialog } from '@/components/ui/confirm-dialog';
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuItem,
  ContextMenuPopup,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubPopup,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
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
import { ExternalLink } from '@/components/ui/external-link';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Fieldset, FieldsetLegend } from '@/components/ui/fieldset';
import { Form } from '@/components/ui/form';
import { ButtonGroup, GroupSeparator } from '@/components/ui/group';
import { ClearableInput, PasswordInput, SearchInput } from '@/components/ui/input-extras';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '@/components/ui/input-group';
import { Kbd } from '@/components/ui/kbd';
import {
  Menu,
  MenuCheckboxItem,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
} from '@/components/ui/menu';
import { Menubar, MenubarTrigger } from '@/components/ui/menubar';
import { MultiSelect, type MultiSelectOption } from '@/components/ui/multi-select';
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from '@/components/ui/navigation-menu';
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
import { Panel, Section } from '@/components/ui/panel';
import {
  Popover,
  PopoverDescription,
  PopoverPopup,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { PreviewCard, PreviewCardPopup, PreviewCardTrigger } from '@/components/ui/preview-card';
import {
  ColorSwatch,
  FieldGroup,
  FocusRing,
  FormActions,
  RequiredIndicator,
  VisuallyHidden,
} from '@/components/ui/primitives-extras';
import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from '@/components/ui/progress';
import { Radio, RadioGroup } from '@/components/ui/radio-group';
import { ResizablePanel, SplitPane, SplitPaneHandle } from '@/components/ui/resizable';
import { ScrollArea } from '@/components/ui/scroll-area';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Slider, SliderValue } from '@/components/ui/slider';
import { Spinner } from '@/components/ui/spinner';
import { Stepper } from '@/components/ui/stepper';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { toastManager } from '@/components/ui/toast';
import { ToggleButton } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AppError } from '@/shared/errors';
import { useDensityStore } from '@/stores';

interface UiComponentsSectionProps {
  readonly portalContainer: HTMLElement | null;
}

export function UiComponentsSection({ portalContainer }: UiComponentsSectionProps): ReactElement {
  const { t } = useTranslation(['designSystem', 'common']);
  const density = useDensityStore((state) => state.mode);

  // 4.1 Buttons
  const [loadingBtn, setLoadingBtn] = useState(false);
  const [togglePressed, setTogglePressed] = useState(true);
  const [formatFlags, setFormatFlags] = useState<string[]>(['bold']);
  const [splitFeedback, setSplitFeedback] = useState<string>('');

  // 4.2 Inputs
  const [clearableValue, setClearableValue] = useState('desktop-tools-default');
  const [passwordValue, setPasswordValue] = useState('dt-secret-key');
  const [searchText, setSearchText] = useState('');
  const [dispatchedSearch, setDispatchedSearch] = useState('');
  const [portLimit, setPortLimit] = useState<number | null>(8080);

  // 4.3 Selection
  const tagOptions: readonly MultiSelectOption[] = [
    { value: 'system', label: t('uiComponents.selection.optSystem') },
    { value: 'network', label: t('uiComponents.selection.optNetwork') },
    { value: 'storage', label: t('uiComponents.selection.optStorage') },
    { value: 'security', label: t('uiComponents.selection.optSecurity') },
  ];
  const [selectedTagValues, setSelectedTagValues] = useState<string[]>(['system', 'network']);
  const selectedTags = tagOptions.filter((option) => selectedTagValues.includes(option.value));
  const [comboValue, setComboValue] = useState<string | null>('ap-east');
  const [selectTier, setSelectTier] = useState<string>('standard');
  const [checkEnabled, setCheckEnabled] = useState(true);
  const [radioScope, setRadioScope] = useState('local');
  const [switchActive, setSwitchActive] = useState(true);
  const [sliderVal, setSliderVal] = useState<number>(64);
  const [segmentedVal, setSegmentedVal] = useState<'list' | 'grid'>('list');

  // 4.4 Forms
  const [instanceName, setInstanceName] = useState('');
  const [formTouched, setFormTouched] = useState(false);
  const [formStatus, setFormStatus] = useState<string | null>(null);

  // 4.5 Navigation
  const [crumbWidth, setCrumbWidth] = useState<number>(380);
  const [lastCrumbLabel, setLastCrumbLabel] = useState<string>('edge-node-01');
  const crumbs: Crumb[] = [
    { id: 'root', label: t('uiComponents.navigation.renameRoot') },
    { id: 'profiles', label: 'profiles' },
    { id: 'windows', label: 'win-x64' },
    { id: 'gateway', label: lastCrumbLabel },
  ];
  const [activeStep, setActiveStep] = useState<number>(1);
  const [page, setPage] = useState<number>(2);

  // 4.6 Menus
  const [lastMenuCommand, setLastMenuCommand] = useState<string>('—');
  const [compactRowsChecked, setCompactRowsChecked] = useState<boolean>(true);
  const [gridChecked, setGridChecked] = useState<boolean>(false);
  const [menuEncoding, setMenuEncoding] = useState<string>('utf8');

  // 4.8 Overlays
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [dangerOpen, setDangerOpen] = useState(false);
  const [dialogResult, setDialogResult] = useState<string>('—');

  // 4.9 Data Display
  const [selectedListId, setSelectedListId] = useState<string>('theme');
  const [removableTags, setRemovableTags] = useState<string[]>(['Tauri 2', 'Base UI', 'OKLCH']);

  // 4.10 Feedback
  const [showBanner, setShowBanner] = useState(true);
  const [retryCount, setRetryCount] = useState(0);

  const splitActions: SplitAction[] = [
    {
      id: 'json',
      label: t('uiComponents.buttons.splitJson'),
      done: t('common:states.done'),
    },
    {
      id: 'toml',
      label: t('uiComponents.buttons.splitToml'),
      done: t('common:states.done'),
    },
  ];

  const permissionErrorSample = new AppError({
    code: 'PERMISSION_DENIED',
    messageKey: 'errors:codes.PERMISSION_DENIED',
    retryable: true,
    requestId: 'req-007',
  });

  const handleSimulatedAsync = (): void => {
    setLoadingBtn(true);
    window.setTimeout(() => {
      setLoadingBtn(false);
    }, 900);
  };

  return (
    <TooltipProvider>
      <div className="space-y-(--dt-space-group-gap)">
        {/* Header Summary */}
        <div className="flex flex-wrap items-start justify-between gap-(--dt-space-form-gap) border-b pb-(--dt-space-form-gap)">
          <div className="max-w-3xl space-y-1">
            <h2 className="font-heading text-(--dt-font-size-title) font-semibold text-foreground">
              {t('uiComponents.header.title')}
            </h2>
            <p className="text-(--dt-font-size-secondary) text-muted-foreground">
              {t('uiComponents.header.description')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info">{t('uiComponents.header.badgeOfficial')}</Badge>
            <Badge variant="success">{t('uiComponents.header.badgeSingleToast')}</Badge>
          </div>
        </div>

        {/* 4.1 Buttons & Actions */}
        <Panel title={t('uiComponents.sections.buttons')}>
          <div className="flex flex-wrap items-center gap-(--dt-space-inline)">
            <Button variant="default">{t('uiComponents.buttons.primary')}</Button>
            <Button variant="secondary">{t('uiComponents.buttons.secondary')}</Button>
            <Button variant="outline">{t('common:actions.cancel')}</Button>
            <Button variant="destructive">
              <Trash2 aria-hidden="true" />
              {t('uiComponents.buttons.destructive')}
            </Button>
            <Button disabled={loadingBtn} onClick={handleSimulatedAsync} variant="outline">
              {loadingBtn && <Spinner className="size-3.5" />}
              {loadingBtn
                ? t('uiComponents.buttons.loadingActive')
                : t('uiComponents.buttons.loadingTrigger')}
            </Button>
            <IconButton
              icon={<RefreshCw />}
              label={t('uiComponents.buttons.iconTooltip')}
              variant="outline"
            />
            <CopyButton value={t('uiComponents.buttons.copySample')}>
              {t('common:actions.copy')}
            </CopyButton>
          </div>

          <Separator className="my-(--dt-space-form-gap)" />

          <div className="flex flex-wrap items-center gap-(--dt-space-form-gap)">
            <ButtonGroup>
              <Button size="sm" variant="outline">
                {t('common:actions.save')}
              </Button>
              <GroupSeparator />
              <Button size="sm" variant="outline">
                {t('common:actions.refresh')}
              </Button>
            </ButtonGroup>

            <ToggleButton
              aria-label={t('uiComponents.buttons.bold')}
              onPressedChange={setTogglePressed}
              pressed={togglePressed}
              variant="outline"
            >
              <Bold aria-hidden="true" />
              {t('uiComponents.buttons.bold')}
            </ToggleButton>

            <ToggleGroup
              multiple
              onValueChange={setFormatFlags}
              value={formatFlags}
              variant="outline"
            >
              <ToggleGroupItem aria-label={t('uiComponents.buttons.bold')} value="bold">
                <Bold aria-hidden="true" />
              </ToggleGroupItem>
              <ToggleGroupItem aria-label={t('uiComponents.buttons.italic')} value="italic">
                <Italic aria-hidden="true" />
              </ToggleGroupItem>
            </ToggleGroup>

            <SplitButton
              actions={splitActions}
              defaultActionId="json"
              onAction={(action) =>
                setSplitFeedback(
                  t('uiComponents.buttons.splitTriggered', {
                    action: action.label,
                  }),
                )
              }
            />
            {splitFeedback && (
              <span className="text-(--dt-font-size-caption) text-muted-foreground">
                {splitFeedback}
              </span>
            )}
          </div>
        </Panel>

        {/* 4.2 Inputs */}
        <Panel title={t('uiComponents.sections.inputs')}>
          <div className="grid grid-cols-1 gap-(--dt-space-form-gap) md:grid-cols-2 lg:grid-cols-3">
            <Field>
              <FieldLabel>{t('uiComponents.inputs.clearableLabel')}</FieldLabel>
              <ClearableInput
                onValueChange={setClearableValue}
                placeholder={t('uiComponents.inputs.clearablePlaceholder')}
                startIcon={<FileCode2 className="size-4 text-muted-foreground" />}
                value={clearableValue}
              />
            </Field>

            <Field>
              <FieldLabel>{t('uiComponents.inputs.passwordLabel')}</FieldLabel>
              <PasswordInput
                onValueChange={setPasswordValue}
                placeholder={t('uiComponents.inputs.passwordPlaceholder')}
                value={passwordValue}
              />
            </Field>

            <Field>
              <FieldLabel>{t('uiComponents.inputs.searchLabel')}</FieldLabel>
              <SearchInput
                onSearch={(q) => setDispatchedSearch(q)}
                onValueChange={setSearchText}
                placeholder={t('uiComponents.inputs.searchPlaceholder')}
                value={searchText}
              />
              <FieldDescription className="dt-tabular">
                {t('uiComponents.inputs.dispatchedQuery', {
                  query: dispatchedSearch || '—',
                })}
              </FieldDescription>
            </Field>

            <Field>
              <FieldLabel>{t('uiComponents.inputs.numberLabel')}</FieldLabel>
              <NumberField
                max={65535}
                min={1}
                onValueChange={(next) => setPortLimit(next)}
                value={portLimit}
              >
                <NumberFieldGroup>
                  <NumberFieldDecrement />
                  <NumberFieldInput />
                  <NumberFieldIncrement />
                </NumberFieldGroup>
              </NumberField>
            </Field>

            <Field>
              <FieldLabel>{t('uiComponents.inputs.addonLabel')}</FieldLabel>
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>{t('uiComponents.inputs.addonPrefix')}</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput defaultValue="localhost" />
                <InputGroupAddon align="inline-end">
                  <InputGroupText>{t('uiComponents.inputs.addonSuffix')}</InputGroupText>
                </InputGroupAddon>
              </InputGroup>
            </Field>

            <Field>
              <FieldLabel>{t('uiComponents.inputs.textareaLabel')}</FieldLabel>
              <Textarea placeholder={t('uiComponents.inputs.textareaPlaceholder')} rows={2} />
            </Field>
          </div>
        </Panel>

        {/* 4.3 Selection & 4.4 Forms */}
        <div className="grid grid-cols-1 gap-(--dt-space-card-gap) lg:grid-cols-2">
          <Panel title={t('uiComponents.sections.selection')}>
            <div className="space-y-(--dt-space-form-gap)">
              <div className="grid grid-cols-1 gap-(--dt-space-form-gap) sm:grid-cols-2">
                <Field>
                  <FieldLabel>{t('uiComponents.selection.multiSelectLabel')}</FieldLabel>
                  <MultiSelect
                    aria-label={t('uiComponents.selection.multiSelectLabel')}
                    onValueChange={(next) => setSelectedTagValues(next.map((item) => item.value))}
                    options={tagOptions}
                    placeholder={t('uiComponents.selection.multiSelectPlaceholder')}
                    portalContainer={portalContainer}
                    value={selectedTags}
                  />
                </Field>

                <Field>
                  <FieldLabel>{t('uiComponents.selection.comboboxLabel')}</FieldLabel>
                  <Combobox
                    onValueChange={(val) => setComboValue(typeof val === 'string' ? val : null)}
                    value={comboValue}
                  >
                    <ComboboxInput
                      placeholder={t('uiComponents.selection.comboboxPlaceholder')}
                      showClear
                    />
                    <ComboboxPopup
                      portalProps={portalContainer ? { container: portalContainer } : undefined}
                    >
                      <ComboboxEmpty>{t('common:states.noResults')}</ComboboxEmpty>
                      <ComboboxList>
                        <ComboboxItem value="ap-east">ap-east-01</ComboboxItem>
                        <ComboboxItem value="us-west">us-west-02</ComboboxItem>
                        <ComboboxItem value="eu-central">eu-central-01</ComboboxItem>
                      </ComboboxList>
                    </ComboboxPopup>
                  </Combobox>
                </Field>
              </div>

              <div className="flex flex-wrap items-center gap-(--dt-space-form-gap)">
                <Select
                  onValueChange={(val) => {
                    if (typeof val === 'string') {
                      setSelectTier(val);
                    }
                  }}
                  value={selectTier}
                >
                  <SelectTrigger className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup
                    portalProps={portalContainer ? { container: portalContainer } : undefined}
                  >
                    <SelectItem value="compact">{t('controls.densityCompact')}</SelectItem>
                    <SelectItem value="standard">{t('controls.densityStandard')}</SelectItem>
                    <SelectItem value="comfortable">{t('controls.densityComfortable')}</SelectItem>
                  </SelectPopup>
                </Select>

                <label className="inline-flex cursor-pointer items-center gap-2 text-(--dt-font-size-body)">
                  <Checkbox
                    checked={checkEnabled}
                    onCheckedChange={(v) => setCheckEnabled(Boolean(v))}
                  />
                  <span>{t('uiComponents.selection.optSystem')}</span>
                </label>

                <label className="inline-flex cursor-pointer items-center gap-2 text-(--dt-font-size-body)">
                  <Switch
                    checked={switchActive}
                    onCheckedChange={(v) => setSwitchActive(Boolean(v))}
                  />
                  <span>{t('uiComponents.selection.optNetwork')}</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-(--dt-space-form-gap)">
                <RadioGroup
                  className="flex-row gap-4"
                  onValueChange={(val) => {
                    if (typeof val === 'string') {
                      setRadioScope(val);
                    }
                  }}
                  value={radioScope}
                >
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-(--dt-font-size-body)">
                    <Radio value="local" />
                    <span>{t('uiComponents.selection.optStorage')}</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-(--dt-font-size-body)">
                    <Radio value="policy" />
                    <span>{t('uiComponents.selection.optSecurity')}</span>
                  </label>
                </RadioGroup>

                <SegmentedControl aria-label={t('uiComponents.selection.segmentedLabel')}>
                  <SegmentedControlItem
                    aria-pressed={segmentedVal === 'list'}
                    data-active={segmentedVal === 'list' ? '' : undefined}
                    onClick={() => setSegmentedVal('list')}
                    type="button"
                  >
                    List
                  </SegmentedControlItem>
                  <SegmentedControlItem
                    aria-pressed={segmentedVal === 'grid'}
                    data-active={segmentedVal === 'grid' ? '' : undefined}
                    onClick={() => setSegmentedVal('grid')}
                    type="button"
                  >
                    Grid
                  </SegmentedControlItem>
                </SegmentedControl>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-(--dt-font-size-caption)">
                  <span className="text-muted-foreground">
                    {t('uiComponents.selection.sliderLabel')}
                  </span>
                  <span className="font-mono dt-tabular">{sliderVal}%</span>
                </div>
                <Slider
                  max={100}
                  min={0}
                  onValueChange={(val) => setSliderVal(Array.isArray(val) ? (val[0] ?? 64) : val)}
                  value={sliderVal}
                >
                  <SliderValue className="sr-only" />
                </Slider>
              </div>
            </div>
          </Panel>

          <Panel title={t('uiComponents.sections.forms')}>
            <Form
              onSubmit={(e) => {
                e.preventDefault();
                setFormTouched(true);
                if (!instanceName.trim()) {
                  setFormStatus(null);
                  return;
                }
                setFormStatus(
                  t('uiComponents.forms.submitValid', {
                    name: instanceName.trim(),
                  }),
                );
              }}
            >
              <Fieldset>
                <FieldsetLegend>{t('uiComponents.forms.groupLegend')}</FieldsetLegend>
                <FieldGroup>
                  <Field invalid={formTouched && !instanceName.trim()}>
                    <FieldLabel>
                      {t('uiComponents.forms.nameLabel')}
                      <RequiredIndicator />
                    </FieldLabel>
                    <ClearableInput
                      aria-invalid={formTouched && !instanceName.trim()}
                      onValueChange={(val) => {
                        setInstanceName(val);
                        setFormStatus(null);
                      }}
                      placeholder={t('uiComponents.forms.namePlaceholder')}
                      value={instanceName}
                    />
                    <FieldDescription>{t('uiComponents.forms.nameHelp')}</FieldDescription>
                    {formTouched && !instanceName.trim() && (
                      <FieldError match={true}>
                        {t('uiComponents.forms.nameErrorRequired')}
                      </FieldError>
                    )}
                  </Field>
                </FieldGroup>
                <FormActions>
                  <Button
                    onClick={() => {
                      setInstanceName('');
                      setFormTouched(false);
                      setFormStatus(null);
                    }}
                    size="sm"
                    type="button"
                    variant="ghost"
                  >
                    {t('uiComponents.forms.resetBtn')}
                  </Button>
                  <Button size="sm" type="submit">
                    {t('uiComponents.forms.submitBtn')}
                  </Button>
                </FormActions>
                {formStatus && <InlineMessage variant="success">{formStatus}</InlineMessage>}
              </Fieldset>
            </Form>
          </Panel>
        </div>

        {/* 4.5 Navigation & 4.6 Menus */}
        <div className="grid grid-cols-1 gap-(--dt-space-card-gap) lg:grid-cols-2">
          <Panel title={t('uiComponents.sections.navigation')}>
            <div className="space-y-(--dt-space-form-gap)">
              <Breadcrumb>
                <BreadcrumbList>
                  <BreadcrumbItem>
                    <BreadcrumbLink href="#overview">
                      {t('uiComponents.navigation.navOverview')}
                    </BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem>
                    <BreadcrumbLink href="#specs">
                      {t('uiComponents.navigation.navSpecs')}
                    </BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem>
                    <BreadcrumbPage>{t('uiComponents.navigation.navTokens')}</BreadcrumbPage>
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>

              <div className="space-y-2 rounded-md border border-border/80 bg-muted/25 p-(--dt-space-inline)">
                <div className="flex items-center justify-between gap-2 text-(--dt-font-size-caption)">
                  <span className="font-medium text-foreground">
                    {t('uiComponents.navigation.breadcrumbTitle')}
                  </span>
                  <span className="font-mono text-muted-foreground dt-tabular">
                    {t('uiComponents.navigation.widthControl', {
                      width: crumbWidth,
                    })}
                  </span>
                </div>
                <input
                  aria-label={t('uiComponents.navigation.breadcrumbTitle')}
                  className="w-full accent-primary"
                  max={520}
                  min={180}
                  onChange={(e) => setCrumbWidth(Number(e.target.value))}
                  type="range"
                  value={crumbWidth}
                />
                <div
                  className="max-w-full overflow-hidden rounded-sm border bg-background px-2 py-1"
                  style={{ width: crumbWidth }}
                >
                  <OverflowBreadcrumb
                    onNavigate={(crumb) => setLastMenuCommand(`breadcrumb:${crumb.id}`)}
                    onRename={(label) => setLastCrumbLabel(label)}
                    segments={crumbs}
                  />
                </div>
              </div>

              <Stepper
                current={activeStep}
                onStepClick={setActiveStep}
                steps={[
                  { id: '1', label: t('uiComponents.navigation.step1') },
                  { id: '2', label: t('uiComponents.navigation.step2') },
                  { id: '3', label: t('uiComponents.navigation.step3') },
                ]}
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Button
                    disabled={activeStep <= 0}
                    onClick={() => setActiveStep((s) => Math.max(0, s - 1))}
                    size="xs"
                    variant="outline"
                  >
                    {t('uiComponents.navigation.prevStep')}
                  </Button>
                  <Button
                    disabled={activeStep >= 2}
                    onClick={() => setActiveStep((s) => Math.min(2, s + 1))}
                    size="xs"
                    variant="outline"
                  >
                    {t('uiComponents.navigation.nextStep')}
                  </Button>
                </div>

                <Pagination className="mx-0 w-auto">
                  <PaginationContent>
                    <PaginationItem>
                      <PaginationPrevious
                        href="#prev"
                        onClick={(e) => {
                          e.preventDefault();
                          setPage((p) => Math.max(1, p - 1));
                        }}
                      />
                    </PaginationItem>
                    {[1, 2, 3].map((pNum) => (
                      <PaginationItem key={pNum}>
                        <PaginationLink
                          href={`#page-${String(pNum)}`}
                          isActive={page === pNum}
                          onClick={(e) => {
                            e.preventDefault();
                            setPage(pNum);
                          }}
                        >
                          {pNum}
                        </PaginationLink>
                      </PaginationItem>
                    ))}
                    <PaginationItem>
                      <PaginationNext
                        href="#next"
                        onClick={(e) => {
                          e.preventDefault();
                          setPage((p) => Math.min(3, p + 1));
                        }}
                      />
                    </PaginationItem>
                  </PaginationContent>
                </Pagination>
              </div>
            </div>
          </Panel>

          <Panel title={t('uiComponents.sections.menus')}>
            <div className="space-y-(--dt-space-form-gap)">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Menubar>
                  <Menu>
                    <MenubarTrigger>{t('uiComponents.menus.menubarFile')}</MenubarTrigger>
                    <MenuPopup>
                      <MenuItem onClick={() => setLastMenuCommand(t('uiComponents.menus.menuNew'))}>
                        {t('uiComponents.menus.menuNew')}
                        <MenuShortcut>Ctrl+N</MenuShortcut>
                      </MenuItem>
                      <MenuSub>
                        <MenuSubTrigger>{t('uiComponents.menus.menuExport')}</MenuSubTrigger>
                        <MenuSubPopup>
                          <MenuItem
                            onClick={() =>
                              setLastMenuCommand(t('uiComponents.menus.menuFormatJson'))
                            }
                          >
                            {t('uiComponents.menus.menuFormatJson')}
                          </MenuItem>
                          <MenuItem
                            onClick={() =>
                              setLastMenuCommand(t('uiComponents.menus.menuFormatYaml'))
                            }
                          >
                            {t('uiComponents.menus.menuFormatYaml')}
                          </MenuItem>
                        </MenuSubPopup>
                      </MenuSub>
                      <MenuSeparator />
                      <MenuRadioGroup
                        onValueChange={(v) => setMenuEncoding(String(v))}
                        value={menuEncoding}
                      >
                        <MenuRadioItem value="utf8">UTF-8</MenuRadioItem>
                        <MenuRadioItem value="utf16">UTF-16LE</MenuRadioItem>
                      </MenuRadioGroup>
                    </MenuPopup>
                  </Menu>

                  <Menu>
                    <MenubarTrigger>{t('uiComponents.menus.menubarView')}</MenubarTrigger>
                    <MenuPopup>
                      <MenuCheckboxItem
                        checked={compactRowsChecked}
                        onCheckedChange={(v) => setCompactRowsChecked(Boolean(v))}
                      >
                        {t('uiComponents.menus.menuCompactLines')}
                      </MenuCheckboxItem>
                      <MenuCheckboxItem
                        checked={gridChecked}
                        onCheckedChange={(v) => setGridChecked(Boolean(v))}
                      >
                        {t('uiComponents.menus.menuShowGrid')}
                      </MenuCheckboxItem>
                    </MenuPopup>
                  </Menu>
                </Menubar>

                <NavigationMenu>
                  <NavigationMenuList>
                    <NavigationMenuItem>
                      <NavigationMenuTrigger>
                        {t('uiComponents.navigation.navSpecs')}
                      </NavigationMenuTrigger>
                      <NavigationMenuContent>
                        <NavigationMenuLink
                          href="#tokens"
                          onClick={(e) => {
                            e.preventDefault();
                            setLastMenuCommand('nav:tokens');
                          }}
                        >
                          <Layers aria-hidden="true" className="size-4" />
                          <span>{t('uiComponents.navigation.navTokens')}</span>
                        </NavigationMenuLink>
                      </NavigationMenuContent>
                    </NavigationMenuItem>
                  </NavigationMenuList>
                </NavigationMenu>
              </div>

              <ContextMenu>
                <ContextMenuTrigger
                  className="flex min-h-24 cursor-context-menu flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border bg-muted/30 p-(--dt-space-panel) text-center transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  tabIndex={0}
                >
                  <span className="font-medium text-(--dt-font-size-body) text-foreground">
                    {t('uiComponents.menus.contextTargetTitle')}
                  </span>
                  <span className="text-(--dt-font-size-caption) text-muted-foreground">
                    {t('uiComponents.menus.contextTargetHint')}
                  </span>
                </ContextMenuTrigger>
                <ContextMenuPopup
                  portalProps={portalContainer ? { container: portalContainer } : undefined}
                >
                  <ContextMenuItem onClick={() => setLastMenuCommand(t('common:actions.refresh'))}>
                    {t('common:actions.refresh')}
                    <ContextMenuShortcut>F5</ContextMenuShortcut>
                  </ContextMenuItem>
                  <ContextMenuSub>
                    <ContextMenuSubTrigger>
                      {t('uiComponents.menus.menuExport')}
                    </ContextMenuSubTrigger>
                    <ContextMenuSubPopup>
                      <ContextMenuItem
                        onClick={() => setLastMenuCommand(t('uiComponents.menus.menuFormatJson'))}
                      >
                        {t('uiComponents.menus.menuFormatJson')}
                      </ContextMenuItem>
                      <ContextMenuItem
                        onClick={() => setLastMenuCommand(t('uiComponents.menus.menuFormatYaml'))}
                      >
                        {t('uiComponents.menus.menuFormatYaml')}
                      </ContextMenuItem>
                    </ContextMenuSubPopup>
                  </ContextMenuSub>
                  <ContextMenuSeparator />
                  <ContextMenuCheckboxItem
                    checked={compactRowsChecked}
                    onCheckedChange={(v) => setCompactRowsChecked(Boolean(v))}
                  >
                    {t('uiComponents.menus.menuCompactLines')}
                  </ContextMenuCheckboxItem>
                </ContextMenuPopup>
              </ContextMenu>

              <p className="text-(--dt-font-size-caption) text-muted-foreground dt-tabular">
                {t('uiComponents.menus.lastCommand', { cmd: lastMenuCommand })}
              </p>
            </div>
          </Panel>
        </div>

        {/* 4.7 Containers & Resizable SplitPane */}
        <Panel subtitle-data="container-demo" title={t('uiComponents.sections.containers')}>
          <div className="space-y-(--dt-space-form-gap)">
            <Section
              description={t('uiComponents.containers.sectionDesc')}
              title={t('uiComponents.containers.sectionTitle')}
            >
              <Accordion className="rounded-md border border-border px-(--dt-space-panel)">
                <AccordionItem value="a1">
                  <AccordionTrigger>{t('uiComponents.containers.accordionItem1')}</AccordionTrigger>
                  <AccordionPanel>{t('uiComponents.containers.accordionBody1')}</AccordionPanel>
                </AccordionItem>
                <AccordionItem value="a2">
                  <AccordionTrigger>{t('uiComponents.containers.accordionItem2')}</AccordionTrigger>
                  <AccordionPanel>{t('uiComponents.containers.accordionBody2')}</AccordionPanel>
                </AccordionItem>
              </Accordion>
            </Section>

            <Collapsible className="rounded-md border border-border/80 bg-muted/20 px-(--dt-space-panel) py-(--dt-space-inline)">
              <CollapsibleTrigger className="flex w-full cursor-pointer items-center justify-between text-(--dt-font-size-body) font-medium text-foreground">
                <span>{t('uiComponents.containers.collapsibleTrigger')}</span>
                <ChevronRight aria-hidden="true" className="size-4" />
              </CollapsibleTrigger>
              <CollapsiblePanel className="pt-2 text-(--dt-font-size-secondary) text-muted-foreground">
                {t('uiComponents.containers.collapsibleBody')}
              </CollapsiblePanel>
            </Collapsible>

            <div className="h-44 overflow-hidden rounded-md border border-border">
              <SplitPane orientation="horizontal">
                <ResizablePanel defaultSize="38%" minSize="22%">
                  <div className="flex h-full flex-col justify-center gap-1 bg-muted/30 p-(--dt-space-panel)">
                    <div className="flex items-center gap-1.5 font-medium text-(--dt-font-size-body)">
                      <FolderTree aria-hidden="true" className="size-4 text-primary" />
                      <span>{t('uiComponents.containers.leftPaneTitle')}</span>
                    </div>
                    <p className="text-(--dt-font-size-caption) text-muted-foreground">
                      {t('uiComponents.containers.leftPaneDesc')}
                    </p>
                  </div>
                </ResizablePanel>
                <SplitPaneHandle />
                <ResizablePanel defaultSize="62%" minSize="30%">
                  <ScrollArea className="h-full p-(--dt-space-panel)">
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 font-medium text-(--dt-font-size-body)">
                        <Terminal aria-hidden="true" className="size-4 text-accent-foreground" />
                        <span>{t('uiComponents.containers.rightPaneTitle')}</span>
                      </div>
                      <p className="text-(--dt-font-size-caption) text-muted-foreground">
                        {t('uiComponents.containers.rightPaneDesc')}
                      </p>
                      <CopyableText value={t('uiComponents.helpers.copySample')} />
                    </div>
                  </ScrollArea>
                </ResizablePanel>
              </SplitPane>
            </div>
          </div>
        </Panel>

        {/* 4.8 Overlays */}
        <Panel title={t('uiComponents.sections.overlays')}>
          <div className="flex flex-wrap items-center gap-(--dt-space-inline)">
            <Button onClick={() => setConfirmOpen(true)} variant="outline">
              {t('uiComponents.overlays.confirmBtn')}
            </Button>
            <Button onClick={() => setDangerOpen(true)} variant="destructive">
              {t('uiComponents.overlays.dangerBtn')}
            </Button>

            <Drawer position="right">
              <DrawerTrigger render={<Button variant="outline" />}>
                {t('uiComponents.overlays.drawerBtn')}
              </DrawerTrigger>
              <DrawerPopup
                portalProps={portalContainer ? { container: portalContainer } : undefined}
              >
                <DrawerHeader>
                  <DrawerTitle>{t('uiComponents.overlays.drawerTitle')}</DrawerTitle>
                  <DrawerDescription>{t('uiComponents.overlays.drawerDesc')}</DrawerDescription>
                </DrawerHeader>
                <DrawerPanel>
                  <KeyValueList
                    items={[
                      {
                        key: t('uiComponents.dataDisplay.kvDensity'),
                        value: density,
                        mono: true,
                      },
                      {
                        key: t('uiComponents.dataDisplay.kvEnvironment'),
                        value: 'Tauri 2 + WebView2',
                      },
                    ]}
                  />
                </DrawerPanel>
                <DrawerFooter>
                  <DrawerClose render={<Button variant="outline" />}>
                    {t('common:actions.close')}
                  </DrawerClose>
                </DrawerFooter>
              </DrawerPopup>
            </Drawer>

            <Popover>
              <PopoverTrigger render={<Button variant="outline" />}>
                {t('uiComponents.overlays.popoverBtn')}
              </PopoverTrigger>
              <PopoverPopup
                portalProps={portalContainer ? { container: portalContainer } : undefined}
              >
                <PopoverTitle>{t('uiComponents.overlays.popoverTitle')}</PopoverTitle>
                <PopoverDescription>{t('uiComponents.overlays.popoverDesc')}</PopoverDescription>
              </PopoverPopup>
            </Popover>

            <PreviewCard>
              <PreviewCardTrigger render={<Button variant="ghost" />}>
                <Sparkles aria-hidden="true" />
                {t('uiComponents.overlays.hoverTrigger')}
              </PreviewCardTrigger>
              <PreviewCardPopup
                portalProps={portalContainer ? { container: portalContainer } : undefined}
              >
                <div className="space-y-1">
                  <div className="font-medium text-foreground">
                    {t('uiComponents.overlays.hoverTitle')}
                  </div>
                  <p className="text-(--dt-font-size-caption) text-muted-foreground">
                    {t('uiComponents.overlays.hoverDesc')}
                  </p>
                </div>
              </PreviewCardPopup>
            </PreviewCard>

            <span className="text-(--dt-font-size-caption) text-muted-foreground">
              {t('uiComponents.overlays.dialogResult', { result: dialogResult })}
            </span>
          </div>

          <ConfirmDialog
            description={t('uiComponents.overlays.confirmDesc')}
            onConfirm={() => {
              setDialogResult('confirmed');
              setConfirmOpen(false);
            }}
            onOpenChange={setConfirmOpen}
            open={confirmOpen}
            portalContainer={portalContainer}
            title={t('uiComponents.overlays.confirmTitle')}
          />

          <DangerDialog
            confirmLabel={t('uiComponents.overlays.dangerAction')}
            description={t('uiComponents.overlays.dangerDesc')}
            onConfirm={() => {
              setDialogResult('danger-cleared');
              setDangerOpen(false);
            }}
            onOpenChange={setDangerOpen}
            open={dangerOpen}
            portalContainer={portalContainer}
            title={t('uiComponents.overlays.dangerTitle')}
          />
        </Panel>

        {/* 4.9 Data Display */}
        <Panel title={t('uiComponents.sections.dataDisplay')}>
          <div className="grid grid-cols-1 gap-(--dt-space-form-gap) lg:grid-cols-3">
            <div className="space-y-(--dt-space-form-gap) lg:col-span-2">
              <div className="grid grid-cols-1 gap-(--dt-space-inline) sm:grid-cols-2">
                <MetricCard
                  delta={t('uiComponents.dataDisplay.metricDelta')}
                  icon={<Activity />}
                  label={t('uiComponents.dataDisplay.metricLabel')}
                  subtitle={t('uiComponents.dataDisplay.metricSub')}
                  trend="up"
                  value={t('uiComponents.dataDisplay.metricValue')}
                />
                <div className="flex flex-col justify-between gap-2 rounded-md border border-border bg-card p-(--dt-space-panel)">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill done doneLabel={t('uiComponents.dataDisplay.pillOnline')} />
                    <Badge variant="warning">{t('uiComponents.dataDisplay.pillDegraded')}</Badge>
                    <AvatarGroup>
                      <Avatar>
                        <AvatarFallback>DT</AvatarFallback>
                      </Avatar>
                      <Avatar>
                        <AvatarFallback>UI</AvatarFallback>
                      </Avatar>
                    </AvatarGroup>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {removableTags.map((tag) => (
                      <Tag
                        key={tag}
                        onRemove={() =>
                          setRemovableTags((prev) => prev.filter((item) => item !== tag))
                        }
                        variant="info"
                      >
                        {tag}
                      </Tag>
                    ))}
                    {removableTags.length < 3 && (
                      <Button
                        onClick={() => setRemovableTags(['Tauri 2', 'Base UI', 'OKLCH'])}
                        size="xs"
                        variant="ghost"
                      >
                        {t('uiComponents.dataDisplay.tagReset')}
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              <List>
                <ListItem
                  description={t('uiComponents.dataDisplay.listItem1Desc')}
                  leading={<Layers />}
                  onSelect={() => setSelectedListId('theme')}
                  selected={selectedListId === 'theme'}
                  trailing={<Badge variant="success">Active</Badge>}
                >
                  {t('uiComponents.dataDisplay.listItem1')}
                </ListItem>
                <ListItem
                  description={t('uiComponents.dataDisplay.listItem2Desc')}
                  leading={<ShieldCheck />}
                  onSelect={() => setSelectedListId('i18n')}
                  selected={selectedListId === 'i18n'}
                  trailing={<Kbd>3 locales</Kbd>}
                >
                  {t('uiComponents.dataDisplay.listItem2')}
                </ListItem>
                <ListItem
                  description={t('uiComponents.dataDisplay.listItem3Desc')}
                  disabled
                  leading={<Download />}
                >
                  {t('uiComponents.dataDisplay.listItem3')}
                </ListItem>
              </List>

              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('components.table.columns.token')}</TableHead>
                    <TableHead>{t('components.table.columns.category')}</TableHead>
                    <TableHead>{t('components.table.columns.status')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell className="font-mono">--dt-brand-primary</TableCell>
                    <TableCell>{t('components.table.rows.r1Category')}</TableCell>
                    <TableCell>
                      <Badge variant="success">{t('components.table.rows.r1Status')}</Badge>
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-mono">--dt-table-row-h</TableCell>
                    <TableCell>{t('components.table.rows.r2Category')}</TableCell>
                    <TableCell>
                      <Badge variant="info">{t('components.table.rows.r2Status')}</Badge>
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>

            <div className="space-y-(--dt-space-form-gap)">
              <KeyValueList
                items={[
                  {
                    key: t('uiComponents.dataDisplay.kvEnvironment'),
                    value: 'Windows 11 x64',
                  },
                  {
                    key: t('uiComponents.dataDisplay.kvSurface'),
                    value: 'Slate-Zinc Solid',
                  },
                  {
                    key: t('uiComponents.dataDisplay.kvDensity'),
                    value: density,
                    mono: true,
                  },
                ]}
              />
              <div className="rounded-md border border-border">
                <EmptyState compact description={t('uiComponents.dataDisplay.emptyDesc')} />
              </div>
              <div className="rounded-md border border-border">
                <NoResults
                  description={t('uiComponents.dataDisplay.noResultsDesc')}
                  onReset={() => setSearchText('')}
                />
              </div>
            </div>
          </div>
        </Panel>

        {/* 4.10 Feedback */}
        <Panel title={t('uiComponents.sections.feedback')}>
          <div className="space-y-(--dt-space-form-gap)">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={() =>
                  toastManager.add({
                    title: t('uiComponents.feedback.toastInfo'),
                    description: t('uiComponents.feedback.toastInfoMsg'),
                    type: 'info',
                  })
                }
                size="sm"
                variant="outline"
              >
                {t('uiComponents.feedback.toastInfo')}
              </Button>
              <Button
                onClick={() =>
                  toastManager.add({
                    title: t('uiComponents.feedback.toastSuccess'),
                    description: t('uiComponents.feedback.toastSuccessMsg'),
                    type: 'success',
                  })
                }
                size="sm"
                variant="outline"
              >
                {t('uiComponents.feedback.toastSuccess')}
              </Button>
              <Button
                onClick={() =>
                  toastManager.add({
                    title: t('uiComponents.feedback.toastError'),
                    description: t('uiComponents.feedback.toastErrorMsg'),
                    type: 'error',
                  })
                }
                size="sm"
                variant="outline"
              >
                {t('uiComponents.feedback.toastError')}
              </Button>
              <Button
                onClick={() => {
                  void toastManager.promise(
                    new Promise<string>((resolve) =>
                      window.setTimeout(
                        () => resolve(t('uiComponents.feedback.toastDoneMsg')),
                        900,
                      ),
                    ),
                    {
                      loading: t('uiComponents.feedback.toastLoadingMsg'),
                      success: (msg) => msg,
                      error: t('uiComponents.feedback.toastErrorMsg'),
                    },
                  );
                }}
                size="sm"
                variant="default"
              >
                {t('uiComponents.feedback.toastLoading')}
              </Button>
            </div>

            {showBanner && (
              <Banner
                description={t('uiComponents.feedback.bannerDesc')}
                onDismiss={() => setShowBanner(false)}
                title={t('uiComponents.feedback.bannerTitle')}
                variant="info"
              />
            )}

            <div className="grid grid-cols-1 gap-(--dt-space-form-gap) md:grid-cols-2">
              <div className="space-y-3">
                <Alert variant="info">
                  <AlertTitle>{t('components.states.infoTitle')}</AlertTitle>
                  <AlertDescription>{t('components.states.infoDesc')}</AlertDescription>
                </Alert>

                <Progress value={68}>
                  <div className="flex items-center justify-between">
                    <ProgressLabel>{t('common:states.loading')}</ProgressLabel>
                    <ProgressValue />
                  </div>
                  <ProgressTrack>
                    <ProgressIndicator />
                  </ProgressTrack>
                </Progress>

                <div className="flex flex-wrap items-center gap-4">
                  <CircularProgress showValue size={40} value={72} />
                  <CircularProgress size={28} />
                  <LoadingState inline label={t('uiComponents.feedback.loadingLabel')} />
                </div>

                <div className="space-y-1.5">
                  <InlineMessage variant="success">
                    {t('uiComponents.feedback.inlineOk')}
                  </InlineMessage>
                  <div>
                    <InlineMessage variant="warning">
                      {t('uiComponents.feedback.inlineWarn')}
                    </InlineMessage>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              </div>

              <div className="space-y-3">
                <ErrorState
                  error={permissionErrorSample}
                  onRetry={() => setRetryCount((c) => c + 1)}
                />
                <RetryPanel
                  description={t('uiComponents.feedback.retryCount', {
                    count: retryCount,
                  })}
                  onRetry={() => setRetryCount((c) => c + 1)}
                />
              </div>
            </div>
          </div>
        </Panel>

        {/* 4.11 Helpers */}
        <Panel title={t('uiComponents.sections.helpers')}>
          <div className="grid grid-cols-1 gap-(--dt-space-form-gap) md:grid-cols-2">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-(--dt-font-size-secondary) text-muted-foreground">
                  {t('uiComponents.helpers.shortcutLabel')}
                </span>
                <ShortcutLabel keys="Ctrl+Shift+P" />
              </div>

              <div className="max-w-sm">
                <TruncatedText
                  className="font-mono text-(--dt-font-size-mono)"
                  text={t('uiComponents.helpers.truncatedSample')}
                  tooltip="always"
                />
              </div>

              <CopyableText value={t('uiComponents.helpers.copySample')} />

              <div className="flex flex-wrap items-center gap-4">
                <ExternalLink href="https://coss.com/ui">
                  {t('uiComponents.helpers.externalLinkLabel')}
                </ExternalLink>

                <ColorSwatch
                  color="var(--dt-brand-primary)"
                  label={t('uiComponents.helpers.swatchLabel')}
                />

                <FocusRing
                  className="rounded-sm border px-2 py-1 text-(--dt-font-size-caption)"
                  tabIndex={0}
                >
                  {t('uiComponents.helpers.focusRingLabel')}
                </FocusRing>

                <VisuallyHidden>{t('uiComponents.helpers.visuallyHiddenNote')}</VisuallyHidden>
              </div>
            </div>

            <div>
              <ColourField />
            </div>
          </div>
        </Panel>
      </div>
    </TooltipProvider>
  );
}
