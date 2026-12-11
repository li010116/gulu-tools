import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Layers,
  Minus,
  Plus,
  RotateCcw,
  Route as RouteIcon,
  Sparkles,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from '@/components/ui/card';
import { useAppBootstrapStore } from '@/stores';

export function BootstrapOverviewPage(): ReactElement {
  const { t } = useTranslation();
  const counter = useAppBootstrapStore((state) => state.counter);
  const increment = useAppBootstrapStore((state) => state.increment);
  const decrement = useAppBootstrapStore((state) => state.decrement);
  const resetCounter = useAppBootstrapStore((state) => state.resetCounter);

  const [expanded, setExpanded] = useState(true);

  return (
    <section aria-labelledby="stack-checks-heading" className="space-y-6">
      <div className="space-y-1">
        <h2 id="stack-checks-heading" className="text-lg font-semibold tracking-tight">
          {t('checks.sectionTitle')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('checks.sectionDescription')}</p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Layers className="size-4 text-muted-foreground" aria-hidden="true" />
                {t('checks.reactTailwind.title')}
              </CardTitle>
              <Badge variant="success">
                <CheckCircle2 aria-hidden="true" />
                {t('checks.reactTailwind.status')}
              </Badge>
            </div>
            <CardDescription>{t('checks.reactTailwind.description')}</CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="size-4 text-muted-foreground" aria-hidden="true" />
                {t('checks.cossUi.title')}
              </CardTitle>
              <Badge variant="info">{t('checks.cossUi.status')}</Badge>
            </div>
            <CardDescription>{t('checks.cossUi.description')}</CardDescription>
          </CardHeader>
          <CardPanel className="flex flex-wrap items-center gap-2">
            <Button size="sm">{t('checks.cossUi.primaryAction')}</Button>
            <Button size="sm" variant="outline">
              {t('checks.cossUi.outlineAction')}
            </Button>
            <Button size="sm" variant="secondary" disabled>
              {t('checks.cossUi.disabledAction')}
            </Button>
          </CardPanel>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Cpu className="size-4 text-muted-foreground" aria-hidden="true" />
              {t('checks.zustand.title')}
            </CardTitle>
            <CardDescription>{t('checks.zustand.description')}</CardDescription>
          </CardHeader>
          <CardPanel className="space-y-3">
            <p className="font-mono text-sm font-medium" aria-live="polite">
              {t('checks.zustand.counterLabel', { count: counter })}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={increment}>
                <Plus aria-hidden="true" />
                {t('checks.zustand.increment')}
              </Button>
              <Button size="sm" variant="outline" onClick={decrement}>
                <Minus aria-hidden="true" />
                {t('checks.zustand.decrement')}
              </Button>
              <Button size="sm" variant="ghost" onClick={resetCounter}>
                <RotateCcw aria-hidden="true" />
                {t('checks.zustand.reset')}
              </Button>
            </div>
          </CardPanel>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="size-4 text-muted-foreground" aria-hidden="true" />
                {t('checks.motion.title')}
              </CardTitle>
              <Badge variant="outline">
                {expanded ? t('checks.motion.stateExpanded') : t('checks.motion.stateCollapsed')}
              </Badge>
            </div>
            <CardDescription>{t('checks.motion.description')}</CardDescription>
          </CardHeader>
          <CardPanel className="space-y-3">
            <Button size="sm" variant="outline" onClick={() => setExpanded((prev) => !prev)}>
              {t('checks.motion.toggle')}
            </Button>
            <motion.div
              animate={{
                opacity: expanded ? 1 : 0.45,
                scale: expanded ? 1 : 0.97,
                y: expanded ? 0 : -4,
              }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="rounded-lg border bg-muted px-3 py-2 text-xs text-muted-foreground"
            >
              {t('checks.motion.preview')}
            </motion.div>
          </CardPanel>
        </Card>

        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <RouteIcon className="size-4 text-muted-foreground" aria-hidden="true" />
              {t('checks.router.title')}
            </CardTitle>
            <CardDescription>{t('checks.router.description')}</CardDescription>
          </CardHeader>
          <CardFooter>
            <Button size="sm" render={<Link to="/ipc" />}>
              {t('checks.router.goToIpc')}
              <ArrowRight aria-hidden="true" />
            </Button>
          </CardFooter>
        </Card>
      </div>
    </section>
  );
}
