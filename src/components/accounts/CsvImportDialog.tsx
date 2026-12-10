import React, { useMemo, useRef, useState } from 'react';
import {
  Check, FileSpreadsheet, Upload, X,
} from 'lucide-react';
import { Checkbox, CheckboxIndicator } from '@ui-sdk/react/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import { useBudget } from '../../store/BudgetContext';
import {
  type CsvColumnMapping,
  type ImportPreviewRow,
  detectCsvPreset,
  parseCsvText,
  prepareImportPreview,
} from '../../engine/csvImporter';
import { formatCents, formatShortDate } from '../../utils/format';
import {
  AppDialog, DialogClose, DialogDescription, DialogTitle,
} from '../ui/AppDialog';

const SAMPLE_TARGET_ACCOUNT_ID = 'acc_checking';
const SAMPLE_TARGET_LABEL = 'New Primary Checking (CSV)';

export const CsvImportDialog: React.FC = () => {
  const {
    isCsvImportOpen,
    setIsCsvImportOpen,
    csvImportAccountId,
  } = useBudget();

  return (
    <AppDialog
      open={isCsvImportOpen}
      onOpenChange={setIsCsvImportOpen}
      maxWidthClass="sm:max-w-2xl"
      contentClassName=""
    >
      {isCsvImportOpen && (
        <CsvImportInner
          key={csvImportAccountId ?? 'default'}
          defaultAccountId={csvImportAccountId}
          onClose={() => setIsCsvImportOpen(false)}
        />
      )}
    </AppDialog>
  );
};

const CsvImportInner: React.FC<{ defaultAccountId: string | null; onClose: () => void }> = ({
  defaultAccountId,
  onClose,
}) => {
  const { state, isSampleMode, importTransactionsBatch } = useBudget();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeAccounts = useMemo(
    () => state.accounts.filter((a) => !a.closed),
    [state.accounts],
  );
  const selectableCategories = useMemo(
    () => state.categories.filter((c) => !c.isCreditCardPayment),
    [state.categories],
  );

  const [accountId, setAccountId] = useState(() => {
    if (isSampleMode) return SAMPLE_TARGET_ACCOUNT_ID;
    return defaultAccountId && activeAccounts.some((a) => a.id === defaultAccountId)
      ? defaultAccountId
      : activeAccounts[0]?.id ?? '';
  });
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

  const previewState = useMemo(
    () => (isSampleMode ? { ...state, transactions: [] } : state),
    [isSampleMode, state],
  );

  const previewRows: ImportPreviewRow[] = useMemo(() => {
    if (!mapping || dataRows.length === 0 || !accountId) return [];
    return prepareImportPreview(dataRows, mapping, accountId, previewState).map((row) => ({
      ...row,
      selected: selectionOverrides[row.rowIndex] ?? row.selected,
      categoryId: row.rowIndex in categoryOverrides ? categoryOverrides[row.rowIndex] : row.categoryId,
    }));
  }, [mapping, dataRows, accountId, previewState, selectionOverrides, categoryOverrides]);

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
        reviewed: false,
      })),
    );
    onClose();
  };

  return (
    <div className="flex flex-col max-h-[88dvh]">
      <div className="p-5 pb-4 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[6px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <DialogTitle className="font-display font-semibold text-[16.5px] leading-tight">
              Import Bank Statement (CSV)
            </DialogTitle>
            <DialogDescription className="text-[12px] text-[var(--text-tertiary)] mt-0.5">
              {isSampleMode
                ? 'Importing replaces demo data with a clean live Primary Checking account.'
                : 'Auto-detects Chase, Apple Card, and most bank CSVs — skips duplicates automatically.'}
            </DialogDescription>
          </div>
        </div>
        <DialogClose
          aria-label="Close"
          className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </DialogClose>
      </div>

      <div className="p-5 overflow-y-auto space-y-4 flex-1 min-h-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[12.5px] font-medium text-[var(--text-secondary)]">
              Import into
            </span>
            {isSampleMode ? (
              <span className="px-3 py-1.5 rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border)] text-[13px] font-medium text-[var(--text-primary)]">
                {SAMPLE_TARGET_LABEL}
              </span>
            ) : (
              <Select
                value={accountId}
                onValueChange={(val) => {
                  if (typeof val === 'string') setAccountId(val);
                }}
              >
                <SelectTrigger
                  aria-label="Import target account"
                  className="px-3 py-1.5 rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border)] text-[13px] text-[var(--text-primary)]"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent
                  sideOffset={4}
                  className="z-[60] max-h-60 overflow-y-auto rounded-[8px] bg-[var(--surface)] border border-[var(--border)] p-1 shadow-[var(--shadow-popover)]"
                >
                  {activeAccounts.map((acc) => (
                    <SelectItem
                      key={acc.id}
                      value={acc.id}
                      label={acc.name}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] text-[12.5px] text-[var(--text-primary)] data-highlighted:bg-[var(--row-hover)] cursor-pointer outline-none"
                    >
                      <span>{acc.name}</span>
                      <SelectItemIndicator>
                        <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
                      </SelectItemIndicator>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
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
          className={`p-5 rounded-[6px] border-2 border-dashed text-center space-y-2 apple-transition ${
            isDragging
              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
              : 'border-[var(--border-strong)] bg-[var(--surface-nested)]/60'
          }`}
        >
          <Upload className="w-5 h-5 text-[var(--accent)] mx-auto" aria-hidden="true" />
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
          <div className="p-3.5 rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border-subtle)] grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[12px]">
            <div>
              <span className="block text-[var(--text-tertiary)] mb-1">Date Col</span>
              <Select
                value={String(mapping.dateCol)}
                onValueChange={(val) => {
                  if (typeof val === 'string') {
                    setMapping((m) => (m ? { ...m, dateCol: Number(val) } : m));
                  }
                }}
              >
                <SelectTrigger aria-label="Date column" className="w-full px-2 py-1 rounded-[4px] bg-[var(--surface)] border border-[var(--border)] text-left truncate">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent sideOffset={4} className="z-[60] rounded-[8px] bg-[var(--surface)] border border-[var(--border)] p-1 shadow-[var(--shadow-popover)]">
                  {headers.map((h, i) => (
                    <SelectItem key={`d_${h}`} value={String(i)} label={h} className="px-2 py-1 rounded-[4px] text-[12px] data-highlighted:bg-[var(--row-hover)] cursor-pointer outline-none">
                      {h}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <span className="block text-[var(--text-tertiary)] mb-1">Payee Col</span>
              <Select
                value={String(mapping.descriptionCol)}
                onValueChange={(val) => {
                  if (typeof val === 'string') {
                    setMapping((m) => (m ? { ...m, descriptionCol: Number(val) } : m));
                  }
                }}
              >
                <SelectTrigger aria-label="Payee column" className="w-full px-2 py-1 rounded-[4px] bg-[var(--surface)] border border-[var(--border)] text-left truncate">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent sideOffset={4} className="z-[60] rounded-[8px] bg-[var(--surface)] border border-[var(--border)] p-1 shadow-[var(--shadow-popover)]">
                  {headers.map((h, i) => (
                    <SelectItem key={`p_${h}`} value={String(i)} label={h} className="px-2 py-1 rounded-[4px] text-[12px] data-highlighted:bg-[var(--row-hover)] cursor-pointer outline-none">
                      {h}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <span className="block text-[var(--text-tertiary)] mb-1">Amount Col</span>
              <Select
                value={String(mapping.amountCol)}
                onValueChange={(val) => {
                  if (typeof val === 'string') {
                    setMapping((m) => (m ? { ...m, amountCol: Number(val) } : m));
                  }
                }}
              >
                <SelectTrigger aria-label="Amount column" className="w-full px-2 py-1 rounded-[4px] bg-[var(--surface)] border border-[var(--border)] text-left truncate">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent sideOffset={4} className="z-[60] rounded-[8px] bg-[var(--surface)] border border-[var(--border)] p-1 shadow-[var(--shadow-popover)]">
                  {headers.map((h, i) => (
                    <SelectItem key={`a_${h}`} value={String(i)} label={h} className="px-2 py-1 rounded-[4px] text-[12px] data-highlighted:bg-[var(--row-hover)] cursor-pointer outline-none">
                      {h}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end pb-1 gap-1.5">
              <Checkbox
                id="csv-invert-sign"
                checked={mapping.invertSign}
                onCheckedChange={(checked) => setMapping((m) => (m ? { ...m, invertSign: Boolean(checked) } : m))}
                className="w-4 h-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] flex items-center justify-center data-checked:bg-[var(--accent)] data-checked:border-[var(--accent)]"
              >
                <CheckboxIndicator className="text-white">
                  <Check className="w-3 h-3" aria-hidden="true" />
                </CheckboxIndicator>
              </Checkbox>
              <label htmlFor="csv-invert-sign" className="cursor-pointer">
                Flip +/−
              </label>
            </div>
          </div>
        )}

        {error && <p className="text-[12.5px] text-[var(--danger)]">{error}</p>}

        {/* Preview List */}
        {previewRows.length > 0 && (
          <div className="rounded-[4px] border border-[var(--border)] overflow-hidden">
            <div className="px-4 py-2.5 bg-[var(--surface-nested)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <span className="text-[var(--text-secondary)]">
                <strong className="text-[var(--text-primary)]">{selectedRows.length}</strong>
                {' selected · '}
                {duplicateCount}
                {' '}
                {duplicateCount === 1 ? 'duplicate' : 'duplicates'}
                {' skipped'}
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
                  <Checkbox
                    aria-label={`Select ${row.payee}`}
                    checked={row.selected}
                    onCheckedChange={(checked) => setSelectionOverrides((prev) => ({
                      ...prev,
                      [row.rowIndex]: Boolean(checked),
                    }))}
                    className="w-4 h-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] flex items-center justify-center data-checked:bg-[var(--accent)] data-checked:border-[var(--accent)]"
                  >
                    <CheckboxIndicator className="text-white">
                      <Check className="w-3 h-3" aria-hidden="true" />
                    </CheckboxIndicator>
                  </Checkbox>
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
                  <Select
                    value={row.categoryId ?? '__rta__'}
                    onValueChange={(val) => {
                      if (typeof val === 'string') {
                        const nextCat = val === '__rta__' ? null : val;
                        setCategoryOverrides((prev) => ({ ...prev, [row.rowIndex]: nextCat }));
                      }
                    }}
                  >
                    <SelectTrigger
                      aria-label={`Category for ${row.payee}`}
                      className="px-2 py-1 rounded-[4px] bg-[var(--surface-nested)] border border-[var(--border)] text-[11.5px] truncate text-left"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent
                      sideOffset={4}
                      className="z-[60] max-h-56 overflow-y-auto rounded-[8px] bg-[var(--surface)] border border-[var(--border)] p-1 shadow-[var(--shadow-popover)]"
                    >
                      <SelectItem
                        value="__rta__"
                        label="Cash to Plan"
                        className="px-2 py-1 rounded-[4px] text-[12px] data-highlighted:bg-[var(--row-hover)] cursor-pointer outline-none"
                      >
                        Cash to Plan
                      </SelectItem>
                      {selectableCategories.map((c) => (
                        <SelectItem
                          key={c.id}
                          value={c.id}
                          label={c.name}
                          className="px-2 py-1 rounded-[4px] text-[12px] data-highlighted:bg-[var(--row-hover)] cursor-pointer outline-none"
                        >
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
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
          className="cta-primary inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-[13px] font-semibold disabled:opacity-40"
        >
          <Check className="w-4 h-4 stroke-[2.4]" aria-hidden="true" />
          <span>
            Import
            {' '}
            {selectedRows.length}
            {' '}
            {selectedRows.length === 1 ? 'Transaction' : 'Transactions'}
          </span>
        </button>
      </div>
    </div>
  );
};
