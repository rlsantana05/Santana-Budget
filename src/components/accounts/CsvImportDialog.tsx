import React, { useMemo, useRef, useState } from 'react';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ui-sdk/react/dialog';
import {
  Check, FileSpreadsheet, Upload, X,
} from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import {
  type CsvColumnMapping,
  type ImportPreviewRow,
  detectCsvPreset,
  parseCsvText,
  prepareImportPreview,
} from '../../engine/csvImporter';
import { formatCents, formatShortDate } from '../../utils/format';

export const CsvImportDialog: React.FC = () => {
  const {
    isCsvImportOpen,
    setIsCsvImportOpen,
    csvImportAccountId,
  } = useBudget();

  return (
    <Dialog
      open={isCsvImportOpen}
      onOpenChange={(nextOpen) => setIsCsvImportOpen(nextOpen)}
    >
      <DialogBackdrop className="fixed inset-0 z-50 bg-black/35 dark:bg-black/65 backdrop-blur-md transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0" />
      <DialogContent
        className="fixed inset-0 z-50 m-auto h-fit max-h-[92dvh] flex flex-col w-[calc(100%-2rem)] max-w-2xl rounded-[22px] bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] outline-none overflow-hidden transition-[opacity,transform] duration-150 data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-95"
        style={{ boxShadow: 'var(--shadow-sheet)' }}
      >
        {isCsvImportOpen && (
          <CsvImportInner
            key={csvImportAccountId ?? 'default'}
            defaultAccountId={csvImportAccountId}
            onClose={() => setIsCsvImportOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};

const CsvImportInner: React.FC<{ defaultAccountId: string | null; onClose: () => void }> = ({
  defaultAccountId,
  onClose,
}) => {
  const { state, importTransactionsBatch } = useBudget();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeAccounts = useMemo(
    () => state.accounts.filter((a) => !a.closed),
    [state.accounts],
  );
  const selectableCategories = useMemo(
    () => state.categories.filter((c) => !c.isCreditCardPayment),
    [state.categories],
  );

  const [accountId, setAccountId] = useState(
    defaultAccountId && activeAccounts.some((a) => a.id === defaultAccountId)
      ? defaultAccountId
      : activeAccounts[0]?.id ?? '',
  );
  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [dataRows, setDataRows] = useState<string[][]>([]);
  const [presetLabel, setPresetLabel] = useState('');
  const [mapping, setMapping] = useState<CsvColumnMapping | null>(null);
  const [showMapping, setShowMapping] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [selectionOverrides, setSelectionOverrides] = useState<Record<number, boolean>>({});
  const [categoryOverrides, setCategoryOverrides] = useState<Record<number, string | null>>({});
  const [error, setError] = useState('');

  const handleFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseCsvText(text);
      if (parsed.length < 2) {
        setError('CSV needs a header row and at least one transaction row.');
        return;
      }
      const [hdrs, ...rows] = parsed;
      const detected = detectCsvPreset(hdrs);
      setFileName(file.name);
      setHeaders(hdrs);
      setDataRows(rows);
      setPresetLabel(detected.label);
      setMapping(detected.mapping);
      setSelectionOverrides({});
      setCategoryOverrides({});
      setError('');
    } catch {
      setError('Could not read CSV file.');
    }
  };

  const previewRows: ImportPreviewRow[] = useMemo(() => {
    if (!mapping || dataRows.length === 0 || !accountId) return [];
    return prepareImportPreview(dataRows, mapping, accountId, state).map((row) => ({
      ...row,
      selected: selectionOverrides[row.rowIndex] ?? row.selected,
      categoryId: row.rowIndex in categoryOverrides ? categoryOverrides[row.rowIndex] : row.categoryId,
    }));
  }, [mapping, dataRows, accountId, state, selectionOverrides, categoryOverrides]);

  const selectedRows = previewRows.filter((r) => r.selected);
  const duplicateCount = previewRows.filter((r) => r.isDuplicate).length;

  const handleImport = () => {
    if (selectedRows.length === 0 || !accountId) return;
    importTransactionsBatch(
      selectedRows.map((r) => ({
        accountId,
        date: r.date,
        payee: r.payee,
        categoryId: r.categoryId,
        memo: 'CSV Import',
        amount: r.amountCents,
        cleared: 'cleared' as const,
      })),
    );
    onClose();
  };

  return (
    <>
      <div className="p-5 pb-4 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-4 h-4" />
          </div>
          <div>
            <DialogTitle className="font-display font-semibold text-[16.5px] leading-tight">
              Import Bank Statement (CSV)
            </DialogTitle>
            <DialogDescription className="text-[12px] text-[var(--text-tertiary)] mt-0.5">
              Auto-detects Chase, Apple Card, and most bank CSVs — skips duplicates automatically.
            </DialogDescription>
          </div>
        </div>
        <DialogClose
          aria-label="Close"
          className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
        >
          <X className="w-4 h-4" />
        </DialogClose>
      </div>

      <div className="p-5 overflow-y-auto space-y-4 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="csv-target-acc" className="text-[12.5px] font-medium text-[var(--text-secondary)]">
              Import into
            </label>
            <select
              id="csv-target-acc"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-[var(--surface-nested)] border border-[var(--border)] text-[13px] text-[var(--text-primary)]"
            >
              {activeAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>

          {presetLabel && (
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)]">
                {presetLabel}
              </span>
              <button
                type="button"
                onClick={() => setShowMapping((s) => !s)}
                className="text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {showMapping ? 'Hide columns' : 'Adjust columns'}
              </button>
            </div>
          )}
        </div>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) {
              handleFile(dropped).catch(() => {});
            }
          }}
          className={`p-5 rounded-[16px] border-2 border-dashed text-center space-y-2 apple-transition ${
            isDragging
              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
              : 'border-[var(--border-strong)] bg-[var(--surface-nested)]/60'
          }`}
        >
          <Upload className="w-5 h-5 text-[var(--accent)] mx-auto" />
          <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
            {fileName ? `Loaded: ${fileName}` : 'Drop a bank .csv statement here'}
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold text-[var(--accent)] bg-[var(--accent-soft)] hover:opacity-85"
          >
            {fileName ? 'Choose Different File' : 'Browse CSV File'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                handleFile(f).catch(() => {});
              }
              e.target.value = '';
            }}
          />
        </div>

        {/* Column Override */}
        {showMapping && mapping && headers.length > 0 && (
          <div className="p-3.5 rounded-[14px] bg-[var(--surface-nested)] grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[12px]">
            <div>
              <label htmlFor="map-date" className="block text-[var(--text-tertiary)] mb-1">
                Date Col
              </label>
              <select
                id="map-date"
                value={mapping.dateCol}
                onChange={(e) => setMapping((m) => (m ? { ...m, dateCol: Number(e.target.value) } : m))}
                className="w-full px-2 py-1 rounded bg-[var(--surface)] border border-[var(--border)]"
              >
                {headers.map((h, i) => (
                  <option key={h} value={i}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="map-desc" className="block text-[var(--text-tertiary)] mb-1">
                Payee Col
              </label>
              <select
                id="map-desc"
                value={mapping.descriptionCol}
                onChange={(e) => setMapping((m) => (m ? { ...m, descriptionCol: Number(e.target.value) } : m))}
                className="w-full px-2 py-1 rounded bg-[var(--surface)] border border-[var(--border)]"
              >
                {headers.map((h, i) => (
                  <option key={h} value={i}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="map-amt" className="block text-[var(--text-tertiary)] mb-1">
                Amount Col
              </label>
              <select
                id="map-amt"
                value={mapping.amountCol}
                onChange={(e) => setMapping((m) => (m ? { ...m, amountCol: Number(e.target.value) } : m))}
                className="w-full px-2 py-1 rounded bg-[var(--surface)] border border-[var(--border)]"
              >
                {headers.map((h, i) => (
                  <option key={h} value={i}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end pb-1">
              <label htmlFor="map-invert" className="flex items-center gap-1.5 cursor-pointer">
                <input
                  id="map-invert"
                  type="checkbox"
                  checked={mapping.invertSign}
                  onChange={(e) => setMapping((m) => (m ? { ...m, invertSign: e.target.checked } : m))}
                  className="accent-[var(--accent)]"
                />
                <span>Flip +/−</span>
              </label>
            </div>
          </div>
        )}

        {error && <p className="text-[12.5px] text-[var(--danger)]">{error}</p>}

        {/* Preview List */}
        {previewRows.length > 0 && (
          <div className="rounded-[16px] border border-[var(--border)] overflow-hidden">
            <div className="px-4 py-2.5 bg-[var(--surface-nested)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <span className="text-[var(--text-secondary)]">
                <strong className="text-[var(--text-primary)]">{selectedRows.length}</strong>
                {' '}
                selected ·
                {' '}
                {duplicateCount}
                {' '}
                {duplicateCount === 1 ? 'duplicate' : 'duplicates'}
                {' '}
                skipped
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next: Record<number, boolean> = {};
                    for (const r of previewRows) next[r.rowIndex] = !r.isDuplicate;
                    setSelectionOverrides(next);
                  }}
                  className="font-medium text-[var(--accent)] hover:opacity-80"
                >
                  New Only
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next: Record<number, boolean> = {};
                    for (const r of previewRows) next[r.rowIndex] = true;
                    setSelectionOverrides(next);
                  }}
                  className="font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Select All
                </button>
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-[var(--border-subtle)]">
              {previewRows.map((row) => (
                <div
                  key={row.rowIndex}
                  className={`grid grid-cols-[24px_82px_1fr_130px_86px] items-center gap-2 px-3 py-2 text-[12.5px] ${
                    row.isDuplicate ? 'opacity-55 bg-[var(--surface-nested)]/40' : ''
                  }`}
                >
                  <input
                    type="checkbox"
                    aria-label={`Select ${row.payee}`}
                    checked={row.selected}
                    onChange={(e) => setSelectionOverrides((prev) => ({
                      ...prev,
                      [row.rowIndex]: e.target.checked,
                    }))}
                    className="accent-[var(--accent)]"
                  />
                  <span className="font-mono-num text-[11.5px] text-[var(--text-tertiary)]">
                    {formatShortDate(row.date)}
                  </span>
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--text-primary)] truncate">
                      {row.payee}
                    </div>
                    {row.isDuplicate && (
                      <span className="text-[10.5px] text-[var(--warning)] font-medium">
                        Likely duplicate
                      </span>
                    )}
                  </div>
                  <select
                    aria-label={`Category for ${row.payee}`}
                    value={row.categoryId ?? '__rta__'}
                    onChange={(e) => {
                      const val = e.target.value === '__rta__' ? null : e.target.value;
                      setCategoryOverrides((prev) => ({ ...prev, [row.rowIndex]: val }));
                    }}
                    className="px-2 py-1 rounded bg-[var(--surface-nested)] border border-[var(--border)] text-[11.5px] truncate"
                  >
                    <option value="__rta__">Cash to Plan</option>
                    {selectableCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <span
                    className={`text-right font-mono-num font-semibold ${
                      row.amountCents > 0 ? 'text-[var(--positive)]' : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {formatCents(row.amountCents, { showSign: row.amountCents > 0 })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="p-4 px-5 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2 shrink-0">
        <DialogClose className="px-4 py-2 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)]">
          Cancel
        </DialogClose>
        <button
          type="button"
          disabled={selectedRows.length === 0}
          onClick={handleImport}
          className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-[13px] font-semibold text-white bg-[var(--positive)] hover:opacity-90 disabled:opacity-40"
        >
          <Check className="w-4 h-4 stroke-[2.4]" />
          <span>
            Import
            {' '}
            {selectedRows.length}
            {' '}
            {selectedRows.length === 1 ? 'Transaction' : 'Transactions'}
          </span>
        </button>
      </div>
    </>
  );
};
