import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichAntworten } from '@/lib/enrich';
import type { Fragen } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useState, useMemo, useCallback } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { FragenDialog } from '@/components/dialogs/FragenDialog';
import { AntwortenDialog } from '@/components/dialogs/AntwortenDialog';
import { StatCard } from '@/components/StatCard';
import {
  IconAlertCircle, IconTool, IconRefresh, IconCheck,
  IconPlus, IconPencil, IconTrash, IconToggleLeft, IconToggleRight,
  IconChartBar, IconMessage, IconQuestionMark, IconUsers,
  IconPlayerPlay, IconPlayerStop, IconEye, IconX,
} from '@tabler/icons-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
} from 'recharts';

const APPGROUP_ID = '6a2296be738fd1883422a3d1';
const REPAIR_ENDPOINT = '/claude/build/repair';

// Consistent chart colors
const CHART_COLORS = [
  'var(--primary)', '#6366f1', '#8b5cf6', '#a78bfa',
  '#c4b5fd', '#818cf8', '#60a5fa', '#34d399',
];

export default function DashboardOverview() {
  const {
    fragen, antworten,
    fragenMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const enrichedAntworten = enrichAntworten(antworten, { fragenMap });

  // UI state — all hooks BEFORE early returns
  const [selectedFrage, setSelectedFrage] = useState<Fragen | null>(null);
  const [frageDialogOpen, setFrageDialogOpen] = useState(false);
  const [editFrage, setEditFrage] = useState<Fragen | null>(null);
  const [deleteFrage, setDeleteFrage] = useState<Fragen | null>(null);
  const [antwortenDialogOpen, setAntwortenDialogOpen] = useState(false);
  const [editAntwort, setEditAntwort] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Derived data
  const aktiveFragen = useMemo(() => fragen.filter(f => f.fields.aktiv), [fragen]);
  const inaktiveFragen = useMemo(() => fragen.filter(f => !f.fields.aktiv), [fragen]);

  const antwortenFuerFrage = useMemo(() => {
    if (!selectedFrage) return [];
    return antworten.filter(a => {
      const id = extractRecordId(a.fields.frage);
      return id === selectedFrage.record_id;
    });
  }, [selectedFrage, antworten]);

  // For the selected question: count answers per option
  const chartData = useMemo(() => {
    if (!selectedFrage) return [];
    const frageTypKey = selectedFrage.fields.fragetyp?.key;
    const isMultipleOrSingle = frageTypKey === 'multiple_choice' || frageTypKey === 'single_choice';

    if (isMultipleOrSingle) {
      // Options from fragenMap (auswahl = multipleapplookup -> references Fragen records as options)
      // Actually: auswahl field in Antworten refers to selected option records from Fragen app
      // We count how many times each Fragen record was selected as an option
      const counts = new Map<string, number>();
      antwortenFuerFrage.forEach(a => {
        // auswahl is multipleapplookup - could be array of URLs
        const auswahlUrls = Array.isArray(a.fields.auswahl)
          ? a.fields.auswahl
          : a.fields.auswahl ? [a.fields.auswahl] : [];
        auswahlUrls.forEach((url: unknown) => {
          const id = extractRecordId(url);
          if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
        });
      });
      // Get option texts from fragen records (other fragen that are options)
      const result: { name: string; count: number }[] = [];
      counts.forEach((count, fragenId) => {
        const frage = fragenMap.get(fragenId);
        const name = frage?.fields.titel ?? frage?.fields.option_text ?? fragenId.slice(-6);
        result.push({ name, count });
      });
      // If no option references found, show raw text options from option_text field
      if (result.length === 0 && selectedFrage.fields.option_text) {
        const options = selectedFrage.fields.option_text.split('\n').map(s => s.trim()).filter(Boolean);
        // Count freitext answers matching options
        const textCounts = new Map<string, number>();
        antwortenFuerFrage.forEach(a => {
          const t = a.fields.freitext?.trim();
          if (t && options.includes(t)) textCounts.set(t, (textCounts.get(t) ?? 0) + 1);
        });
        options.forEach(opt => result.push({ name: opt, count: textCounts.get(opt) ?? 0 }));
      }
      return result.sort((a, b) => b.count - a.count);
    }
    return [];
  }, [selectedFrage, antwortenFuerFrage, fragenMap]);

  const freitextAntworten = useMemo(() => {
    if (!selectedFrage) return [];
    const frageTypKey = selectedFrage.fields.fragetyp?.key;
    if (frageTypKey !== 'freitext_wortwolke') return [];
    return antwortenFuerFrage
      .map(a => a.fields.freitext?.trim())
      .filter((t): t is string => !!t);
  }, [selectedFrage, antwortenFuerFrage]);

  // Word cloud: count word frequencies
  const wordCloudData = useMemo(() => {
    const counts = new Map<string, number>();
    freitextAntworten.forEach(text => {
      text.toLowerCase()
        .replace(/[^\w\säöüß]/g, ' ')
        .split(/\s+/)
        .filter(w => w.length > 2)
        .forEach(w => counts.set(w, (counts.get(w) ?? 0) + 1));
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 40)
      .map(([word, count]) => ({ word, count }));
  }, [freitextAntworten]);

  const handleToggleAktiv = useCallback(async (frage: Fragen) => {
    setTogglingId(frage.record_id);
    try {
      await LivingAppsService.updateFragenEntry(frage.record_id, {
        aktiv: !frage.fields.aktiv,
      });
      fetchAll();
    } finally {
      setTogglingId(null);
    }
  }, [fetchAll]);

  const handleDeleteFrage = useCallback(async () => {
    if (!deleteFrage) return;
    await LivingAppsService.deleteFragenEntry(deleteFrage.record_id);
    if (selectedFrage?.record_id === deleteFrage.record_id) setSelectedFrage(null);
    setDeleteFrage(null);
    fetchAll();
  }, [deleteFrage, selectedFrage, fetchAll]);

  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  const frageTypLabel = (frage: Fragen) => {
    const key = frage.fields.fragetyp?.key ?? '';
    const opts = LOOKUP_OPTIONS['fragen']?.fragetyp ?? [];
    return opts.find(o => o.key === key)?.label ?? key;
  };

  const frageTypBadgeColor = (key: string | undefined) => {
    if (key === 'multiple_choice') return 'bg-blue-100 text-blue-700';
    if (key === 'single_choice') return 'bg-violet-100 text-violet-700';
    if (key === 'freitext_wortwolke') return 'bg-emerald-100 text-emerald-700';
    return 'bg-muted text-muted-foreground';
  };

  return (
    <div className="space-y-6">
      {/* Header + KPIs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Abstimmungs-Steuerung</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Fragen aktivieren, Ergebnisse live auswerten</p>
        </div>
        <Button
          onClick={() => { setEditFrage(null); setFrageDialogOpen(true); }}
          className="shrink-0"
        >
          <IconPlus size={16} className="mr-1.5 shrink-0" />
          Neue Frage
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          title="Fragen gesamt"
          value={String(fragen.length)}
          description="Alle Fragen"
          icon={<IconQuestionMark size={18} className="text-muted-foreground" />}
        />
        <StatCard
          title="Aktiv"
          value={String(aktiveFragen.length)}
          description="Gerade aktiv"
          icon={<IconPlayerPlay size={18} className="text-muted-foreground" />}
        />
        <StatCard
          title="Antworten"
          value={String(antworten.length)}
          description="Gesamt eingegangen"
          icon={<IconUsers size={18} className="text-muted-foreground" />}
        />
        <StatCard
          title="Ausgewählt"
          value={selectedFrage ? '1' : '—'}
          description={selectedFrage ? (selectedFrage.fields.titel ?? 'Frage') : 'Keine Auswahl'}
          icon={<IconEye size={18} className="text-muted-foreground" />}
        />
      </div>

      {/* Main workspace: split layout */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 min-h-[520px]">
        {/* Left: Questions list */}
        <div className="lg:col-span-2 flex flex-col gap-3">
          {/* Active questions */}
          {aktiveFragen.length > 0 && (
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="px-4 py-3 border-b border-border bg-emerald-50/60 flex items-center gap-2">
                <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-sm font-semibold text-emerald-700">Aktive Fragen</span>
                <Badge className="ml-auto bg-emerald-100 text-emerald-700 text-xs">{aktiveFragen.length}</Badge>
              </div>
              <div className="divide-y divide-border">
                {aktiveFragen.map(frage => (
                  <FrageZeile
                    key={frage.record_id}
                    frage={frage}
                    isSelected={selectedFrage?.record_id === frage.record_id}
                    antwortenCount={antworten.filter(a => extractRecordId(a.fields.frage) === frage.record_id).length}
                    frageTypLabel={frageTypLabel(frage)}
                    frageTypBadgeColor={frageTypBadgeColor(frage.fields.fragetyp?.key)}
                    toggling={togglingId === frage.record_id}
                    onSelect={() => setSelectedFrage(frage.record_id === selectedFrage?.record_id ? null : frage)}
                    onToggle={() => handleToggleAktiv(frage)}
                    onEdit={() => { setEditFrage(frage); setFrageDialogOpen(true); }}
                    onDelete={() => setDeleteFrage(frage)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Inactive questions */}
          <div className="rounded-2xl border border-border bg-card overflow-hidden">
            <div className="px-4 py-3 border-b border-border bg-muted/40 flex items-center gap-2">
              <IconPlayerStop size={14} className="text-muted-foreground shrink-0" />
              <span className="text-sm font-semibold text-muted-foreground">Inaktive Fragen</span>
              <Badge variant="secondary" className="ml-auto text-xs">{inaktiveFragen.length}</Badge>
            </div>
            {inaktiveFragen.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                Keine inaktiven Fragen
              </div>
            ) : (
              <div className="divide-y divide-border">
                {inaktiveFragen.map(frage => (
                  <FrageZeile
                    key={frage.record_id}
                    frage={frage}
                    isSelected={selectedFrage?.record_id === frage.record_id}
                    antwortenCount={antworten.filter(a => extractRecordId(a.fields.frage) === frage.record_id).length}
                    frageTypLabel={frageTypLabel(frage)}
                    frageTypBadgeColor={frageTypBadgeColor(frage.fields.fragetyp?.key)}
                    toggling={togglingId === frage.record_id}
                    onSelect={() => setSelectedFrage(frage.record_id === selectedFrage?.record_id ? null : frage)}
                    onToggle={() => handleToggleAktiv(frage)}
                    onEdit={() => { setEditFrage(frage); setFrageDialogOpen(true); }}
                    onDelete={() => setDeleteFrage(frage)}
                  />
                ))}
              </div>
            )}
            {fragen.length === 0 && (
              <div className="px-4 py-12 flex flex-col items-center gap-3 text-center">
                <IconQuestionMark size={40} className="text-muted-foreground" stroke={1.5} />
                <p className="text-sm text-muted-foreground">Noch keine Fragen vorhanden.<br />Erstelle die erste Frage!</p>
                <Button variant="outline" size="sm" onClick={() => { setEditFrage(null); setFrageDialogOpen(true); }}>
                  <IconPlus size={14} className="mr-1" /> Frage erstellen
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Right: Results panel */}
        <div className="lg:col-span-3 rounded-2xl border border-border bg-card overflow-hidden flex flex-col">
          {!selectedFrage ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center p-8">
              <IconChartBar size={48} className="text-muted-foreground" stroke={1.5} />
              <div>
                <p className="font-semibold text-foreground">Frage auswählen</p>
                <p className="text-sm text-muted-foreground mt-1">Klicke links auf eine Frage, um die Ergebnisse zu sehen</p>
              </div>
            </div>
          ) : (
            <>
              {/* Result header */}
              <div className="px-5 py-4 border-b border-border flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${frageTypBadgeColor(selectedFrage.fields.fragetyp?.key)}`}>
                      {frageTypLabel(selectedFrage)}
                    </span>
                    {selectedFrage.fields.aktiv && (
                      <span className="flex items-center gap-1 text-xs text-emerald-600 font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        Aktiv
                      </span>
                    )}
                    {selectedFrage.fields.session && (
                      <span className="text-xs text-muted-foreground truncate">Session: {selectedFrage.fields.session}</span>
                    )}
                  </div>
                  <h2 className="font-semibold text-foreground mt-1.5 text-base leading-snug">
                    {selectedFrage.fields.titel ?? '—'}
                  </h2>
                </div>
                <button
                  onClick={() => setSelectedFrage(null)}
                  className="shrink-0 p-1.5 rounded-lg hover:bg-muted transition-colors"
                  aria-label="Schließen"
                >
                  <IconX size={16} className="text-muted-foreground" />
                </button>
              </div>

              {/* Result body */}
              <div className="flex-1 overflow-y-auto p-5">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <IconUsers size={16} className="text-muted-foreground shrink-0" />
                    <span className="text-sm font-medium text-foreground">
                      {antwortenFuerFrage.length} {antwortenFuerFrage.length === 1 ? 'Antwort' : 'Antworten'}
                    </span>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => { setEditAntwort(null); setAntwortenDialogOpen(true); }}
                  >
                    <IconPlus size={14} className="mr-1 shrink-0" />
                    Antwort erfassen
                  </Button>
                </div>

                {/* Chart for Multiple/Single Choice */}
                {(selectedFrage.fields.fragetyp?.key === 'multiple_choice' || selectedFrage.fields.fragetyp?.key === 'single_choice') && (
                  <div>
                    {chartData.length > 0 ? (
                      <div className="w-full overflow-x-auto">
                        <ResponsiveContainer width="100%" height={Math.max(180, chartData.length * 44)}>
                          <BarChart
                            data={chartData}
                            layout="vertical"
                            margin={{ top: 4, right: 24, left: 8, bottom: 4 }}
                          >
                            <XAxis type="number" allowDecimals={false} stroke="var(--muted-foreground)" tick={{ fontSize: 11 }} />
                            <YAxis
                              type="category"
                              dataKey="name"
                              width={120}
                              stroke="var(--muted-foreground)"
                              tick={{ fontSize: 12 }}
                              tickFormatter={(v: string) => v.length > 18 ? v.slice(0, 17) + '…' : v}
                            />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: 'var(--background)',
                                border: '1px solid var(--border)',
                                borderRadius: '8px',
                                fontSize: 12,
                              }}
                              formatter={(v: number) => [`${v} Stimmen`, '']}
                            />
                            <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                              {chartData.map((_, i) => (
                                <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center py-12 gap-2 text-center">
                        <IconChartBar size={36} className="text-muted-foreground" stroke={1.5} />
                        <p className="text-sm text-muted-foreground">Noch keine Antworten eingegangen</p>
                      </div>
                    )}
                  </div>
                )}

                {/* Word cloud for Freitext */}
                {selectedFrage.fields.fragetyp?.key === 'freitext_wortwolke' && (
                  <div>
                    {wordCloudData.length > 0 ? (
                      <div className="flex flex-wrap gap-2 py-4">
                        {wordCloudData.map(({ word, count }) => {
                          const maxCount = wordCloudData[0].count;
                          const ratio = count / maxCount;
                          const size = ratio > 0.7 ? 'text-2xl font-bold' : ratio > 0.4 ? 'text-lg font-semibold' : ratio > 0.2 ? 'text-base font-medium' : 'text-sm';
                          const colorIdx = Math.floor(ratio * (CHART_COLORS.length - 1));
                          return (
                            <span
                              key={word}
                              className={`${size} px-1.5 py-0.5 rounded-md cursor-default select-none transition-transform hover:scale-105`}
                              style={{ color: CHART_COLORS[colorIdx] }}
                              title={`${count}×`}
                            >
                              {word}
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center py-12 gap-2 text-center">
                        <IconMessage size={36} className="text-muted-foreground" stroke={1.5} />
                        <p className="text-sm text-muted-foreground">Noch keine Freitextantworten</p>
                      </div>
                    )}
                    {/* Show raw texts below word cloud */}
                    {freitextAntworten.length > 0 && (
                      <div className="mt-4 border-t border-border pt-4 space-y-2">
                        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">Alle Antworten</p>
                        {freitextAntworten.map((text, i) => (
                          <div key={i} className="text-sm text-foreground bg-muted/40 rounded-lg px-3 py-2">
                            {text}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* No type set */}
                {!selectedFrage.fields.fragetyp && antwortenFuerFrage.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-12 gap-2 text-center">
                    <IconChartBar size={36} className="text-muted-foreground" stroke={1.5} />
                    <p className="text-sm text-muted-foreground">Kein Fragetyp gesetzt</p>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Fragen Dialog */}
      <FragenDialog
        open={frageDialogOpen}
        onClose={() => { setFrageDialogOpen(false); setEditFrage(null); }}
        onSubmit={async (fields) => {
          if (editFrage) {
            await LivingAppsService.updateFragenEntry(editFrage.record_id, fields);
          } else {
            await LivingAppsService.createFragenEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={editFrage?.fields}
        recordId={editFrage?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Fragen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Fragen']}
      />

      {/* Antworten Dialog */}
      <AntwortenDialog
        open={antwortenDialogOpen}
        onClose={() => { setAntwortenDialogOpen(false); setEditAntwort(null); }}
        onSubmit={async (fields) => {
          const submitFields = { ...fields };
          // Pre-fill the frage reference if a question is selected
          if (selectedFrage && !submitFields.frage) {
            submitFields.frage = createRecordUrl(APP_IDS.FRAGEN, selectedFrage.record_id);
          }
          if (editAntwort) {
            await LivingAppsService.updateAntwortenEntry(editAntwort, submitFields);
          } else {
            await LivingAppsService.createAntwortenEntry(submitFields);
          }
          fetchAll();
        }}
        defaultValues={
          editAntwort
            ? antworten.find(a => a.record_id === editAntwort)?.fields
            : selectedFrage
              ? { frage: createRecordUrl(APP_IDS.FRAGEN, selectedFrage.record_id) }
              : undefined
        }
        recordId={editAntwort ?? undefined}
        fragenList={fragen}
        enablePhotoScan={AI_PHOTO_SCAN['Antworten']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Antworten']}
      />

      {/* Confirm delete */}
      <ConfirmDialog
        open={!!deleteFrage}
        title="Frage löschen"
        description={`Frage "${deleteFrage?.fields.titel ?? ''}" und alle zugehörigen Antworten wirklich löschen?`}
        onConfirm={handleDeleteFrage}
        onClose={() => setDeleteFrage(null)}
      />
    </div>
  );
}

// --- Sub-components ---

interface FrageZeileProps {
  frage: Fragen;
  isSelected: boolean;
  antwortenCount: number;
  frageTypLabel: string;
  frageTypBadgeColor: string;
  toggling: boolean;
  onSelect: () => void;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

function FrageZeile({
  frage, isSelected, antwortenCount, frageTypLabel, frageTypBadgeColor,
  toggling, onSelect, onToggle, onEdit, onDelete,
}: FrageZeileProps) {
  return (
    <div
      className={`group flex items-start gap-3 px-4 py-3 cursor-pointer transition-colors ${
        isSelected ? 'bg-primary/5 border-l-2 border-primary' : 'hover:bg-muted/40 border-l-2 border-transparent'
      }`}
      onClick={onSelect}
    >
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-foreground truncate">
          {frage.fields.titel ?? '(Kein Titel)'}
        </p>
        <div className="flex items-center gap-2 mt-1 flex-wrap">
          <span className={`text-xs px-1.5 py-0.5 rounded-full ${frageTypBadgeColor}`}>
            {frageTypLabel}
          </span>
          <span className="text-xs text-muted-foreground flex items-center gap-0.5">
            <IconUsers size={11} className="shrink-0" />
            {antwortenCount}
          </span>
          {frage.fields.session && (
            <span className="text-xs text-muted-foreground truncate max-w-[100px]">{frage.fields.session}</span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
        <button
          onClick={onToggle}
          disabled={toggling}
          className="p-1.5 rounded-lg hover:bg-muted transition-colors"
          title={frage.fields.aktiv ? 'Deaktivieren' : 'Aktivieren'}
          aria-label={frage.fields.aktiv ? 'Frage deaktivieren' : 'Frage aktivieren'}
        >
          {toggling ? (
            <span className="block w-4 h-4 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin" />
          ) : frage.fields.aktiv ? (
            <IconToggleRight size={18} className="text-emerald-600" />
          ) : (
            <IconToggleLeft size={18} className="text-muted-foreground" />
          )}
        </button>
        <button
          onClick={onEdit}
          className="p-1.5 rounded-lg hover:bg-muted transition-colors"
          title="Bearbeiten"
          aria-label="Frage bearbeiten"
        >
          <IconPencil size={14} className="text-muted-foreground" />
        </button>
        <button
          onClick={onDelete}
          className="p-1.5 rounded-lg hover:bg-destructive/10 transition-colors"
          title="Löschen"
          aria-label="Frage löschen"
        >
          <IconTrash size={14} className="text-destructive" />
        </button>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-9 w-36" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
      </div>
      <Skeleton className="h-96 rounded-2xl" />
    </div>
  );
}

function DashboardError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const [repairing, setRepairing] = useState(false);
  const [repairStatus, setRepairStatus] = useState('');
  const [repairDone, setRepairDone] = useState(false);
  const [repairFailed, setRepairFailed] = useState(false);

  const handleRepair = async () => {
    setRepairing(true);
    setRepairStatus('Reparatur wird gestartet...');
    setRepairFailed(false);

    const errorContext = JSON.stringify({
      type: 'data_loading',
      message: error.message,
      stack: (error.stack ?? '').split('\n').slice(0, 10).join('\n'),
      url: window.location.href,
    });

    try {
      const resp = await fetch(REPAIR_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ appgroup_id: APPGROUP_ID, error_context: errorContext }),
      });

      if (!resp.ok || !resp.body) {
        setRepairing(false);
        setRepairFailed(true);
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const raw of lines) {
          const line = raw.trim();
          if (!line.startsWith('data: ')) continue;
          const content = line.slice(6);
          if (content.startsWith('[STATUS]')) {
            setRepairStatus(content.replace(/^\[STATUS]\s*/, ''));
          }
          if (content.startsWith('[DONE]')) {
            setRepairDone(true);
            setRepairing(false);
          }
          if (content.startsWith('[ERROR]') && !content.includes('Dashboard-Links')) {
            setRepairFailed(true);
          }
        }
      }
    } catch {
      setRepairing(false);
      setRepairFailed(true);
    }
  };

  if (repairDone) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-4">
        <div className="w-12 h-12 rounded-2xl bg-green-500/10 flex items-center justify-center">
          <IconCheck size={22} className="text-green-500" />
        </div>
        <div className="text-center">
          <h3 className="font-semibold text-foreground mb-1">Dashboard repariert</h3>
          <p className="text-sm text-muted-foreground max-w-xs">Das Problem wurde behoben. Bitte laden Sie die Seite neu.</p>
        </div>
        <Button size="sm" onClick={() => window.location.reload()}>
          <IconRefresh size={14} className="mr-1" />Neu laden
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center py-24 gap-4">
      <div className="w-12 h-12 rounded-2xl bg-destructive/10 flex items-center justify-center">
        <IconAlertCircle size={22} className="text-destructive" />
      </div>
      <div className="text-center">
        <h3 className="font-semibold text-foreground mb-1">Fehler beim Laden</h3>
        <p className="text-sm text-muted-foreground max-w-xs">
          {repairing ? repairStatus : error.message}
        </p>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={onRetry} disabled={repairing}>Erneut versuchen</Button>
        <Button size="sm" onClick={handleRepair} disabled={repairing}>
          {repairing
            ? <span className="inline-block w-3.5 h-3.5 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin mr-1" />
            : <IconTool size={14} className="mr-1" />}
          {repairing ? 'Reparatur läuft...' : 'Dashboard reparieren'}
        </Button>
      </div>
      {repairFailed && <p className="text-sm text-destructive">Automatische Reparatur fehlgeschlagen. Bitte kontaktieren Sie den Support.</p>}
    </div>
  );
}
