import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectOptionGroup {
  label: string;
  options: SelectOption[];
}

export interface SelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  /** Flat list of options. Combine with `groups` only if both are needed. */
  options?: SelectOption[];
  /** Options shown under group headings (for example relationship categories). */
  groups?: SelectOptionGroup[];
  placeholder?: string;
  disabled?: boolean;
  /** `sm` is a compact trigger for tight rows such as access controls. */
  size?: 'sm' | 'md';
  className?: string;
  menuClassName?: string;
  /** Defaults to on when there are more than nine options. */
  searchable?: boolean;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  'aria-required'?: boolean;
}

interface RenderedGroup {
  label: string;
  options: SelectOption[];
}

/**
 * High-fidelity dropdown: a styled trigger with an anchored popover, selected
 * check mark, grouped headings, optional search, typeahead and full keyboard
 * support (Arrow keys, Home/End, Enter/Space, Escape). It keeps the same
 * external label association as a native select through `id` + `<label for>`.
 */
export function Select({
  id,
  value,
  onChange,
  options,
  groups,
  placeholder = 'Select an option',
  disabled = false,
  size = 'md',
  className,
  menuClassName,
  searchable,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  'aria-required': ariaRequired,
}: SelectProps) {
  const autoId = useId();
  const baseId = id ?? autoId;
  const listboxId = `${baseId}-listbox`;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const [openUp, setOpenUp] = useState(false);
  const [alignRight, setAlignRight] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const typeaheadRef = useRef({ text: '', at: 0 });

  const allOptions = useMemo(() => {
    const grouped = (groups ?? []).flatMap((group) => group.options);
    return [...(options ?? []), ...grouped];
  }, [groups, options]);

  const isSearchable = searchable ?? allOptions.length > 9;

  const visibleGroups = useMemo<RenderedGroup[]>(() => {
    const needle = query.trim().toLowerCase();
    const matches = (option: SelectOption) => !needle || option.label.toLowerCase().includes(needle);
    if (groups && groups.length > 0) {
      const result: RenderedGroup[] = [];
      const standalone = (options ?? []).filter(matches);
      if (standalone.length > 0) result.push({ label: '', options: standalone });
      for (const group of groups) {
        const groupOptions = group.options.filter(matches);
        if (groupOptions.length > 0) result.push({ label: group.label, options: groupOptions });
      }
      return result;
    }
    return [{ label: '', options: (options ?? []).filter(matches) }];
  }, [groups, options, query]);

  const visibleOptions = useMemo(
    () => visibleGroups.flatMap((group) => group.options),
    [visibleGroups],
  );

  const selectedOption = allOptions.find((option) => option.value === value);
  const displayLabel = selectedOption?.label ?? placeholder;
  const displayMuted = !selectedOption || selectedOption.value === '';

  const optionId = (index: number) => `${baseId}-option-${index}`;

  function closeMenu() {
    setOpen(false);
    setQuery('');
    setHighlightIndex(-1);
  }

  function openMenu() {
    if (disabled) return;
    const selectedIndex = allOptions.findIndex((option) => option.value === value && !option.disabled);
    const firstEnabled = allOptions.findIndex((option) => !option.disabled);
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUp(spaceBelow < 300 && rect.top > spaceBelow);
      setAlignRight(rect.left + rect.width / 2 > window.innerWidth / 2);
    }
    setQuery('');
    setHighlightIndex(selectedIndex >= 0 ? selectedIndex : firstEnabled);
    setOpen(true);
  }

  function choose(option: SelectOption) {
    if (option.disabled) return;
    const changed = option.value !== value;
    closeMenu();
    if (changed) onChange(option.value);
  }

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        closeMenu();
      }
    };
    const handleResize = () => closeMenu();
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [open]);

  useEffect(() => {
    if (open && isSearchable) searchRef.current?.focus();
  }, [open, isSearchable]);

  useEffect(() => {
    if (!open || highlightIndex < 0) return;
    const highlighted = listRef.current?.querySelector<HTMLElement>('[data-highlighted="true"]');
    highlighted?.scrollIntoView?.({ block: 'nearest' });
  }, [open, highlightIndex, query]);

  function handleSearchChange(event: ChangeEvent<HTMLInputElement>) {
    setQuery(event.target.value);
    setHighlightIndex(visibleOptions.findIndex((option) => !option.disabled));
  }

  function moveHighlight(step: 1 | -1) {
    if (visibleOptions.length === 0) return;
    let next = highlightIndex;
    if (next < 0) next = step === 1 ? -1 : 0;
    for (let attempt = 0; attempt < visibleOptions.length; attempt += 1) {
      next = (next + step + visibleOptions.length) % visibleOptions.length;
      const candidate = visibleOptions[next];
      if (candidate && !candidate.disabled) {
        setHighlightIndex(next);
        return;
      }
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const { key } = event;

    if (!open) {
      if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ') {
        event.preventDefault();
        openMenu();
      }
      return;
    }

    if (key === 'Tab') {
      closeMenu();
      return;
    }
    if (key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
      triggerRef.current?.focus();
      return;
    }
    if (key === 'ArrowDown') {
      event.preventDefault();
      moveHighlight(1);
      return;
    }
    if (key === 'ArrowUp') {
      event.preventDefault();
      moveHighlight(-1);
      return;
    }
    if (key === 'Home' || key === 'End') {
      event.preventDefault();
      const ordered = key === 'Home' ? [...visibleOptions] : [...visibleOptions].reverse();
      const position = ordered.findIndex((option) => !option.disabled);
      if (position >= 0) {
        setHighlightIndex(key === 'Home' ? position : visibleOptions.length - 1 - position);
      }
      return;
    }
    if (key === 'Enter' || (key === ' ' && !isSearchable)) {
      event.preventDefault();
      const option = highlightIndex >= 0 ? visibleOptions[highlightIndex] : undefined;
      if (option && !option.disabled) {
        choose(option);
        triggerRef.current?.focus();
      }
      return;
    }

    // Typeahead for non-searchable lists: typing letters jumps to the next match.
    if (!isSearchable && key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = event.timeStamp;
      const previous = typeaheadRef.current;
      const text = now - previous.at > 700 ? key : previous.text + key;
      typeaheadRef.current = { text, at: now };
      const needle = text.toLowerCase();
      const start = highlightIndex >= 0 ? highlightIndex + 1 : 0;
      for (let offset = 0; offset < visibleOptions.length; offset += 1) {
        const index = (start + offset) % visibleOptions.length;
        const option = visibleOptions[index];
        if (option && !option.disabled && option.label.toLowerCase().startsWith(needle)) {
          setHighlightIndex(index);
          break;
        }
      }
      event.preventDefault();
    }
  }

  const sizeClasses =
    size === 'sm'
      ? 'min-h-9 w-full rounded-xl px-3 py-1.5 text-xs font-bold focus:ring-2'
      : 'min-h-12 w-full rounded-2xl px-4 py-3 text-base font-medium focus:ring-4';

  const openRing = size === 'sm' ? 'border-brand ring-2 ring-brand/10' : 'border-brand ring-4 ring-brand/10';

  return (
    <div
      ref={rootRef}
      className={cn('relative w-full', open && 'z-50', className)}
      onKeyDown={handleKeyDown}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={open && highlightIndex >= 0 ? optionId(highlightIndex) : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid || undefined}
        aria-required={ariaRequired || undefined}
        disabled={disabled}
        onClick={() => (open ? closeMenu() : openMenu())}
        className={cn(
          'flex items-center justify-between gap-2 border border-line-strong bg-surface text-left text-ink shadow-[0_1px_2px_rgb(61_36_18/0.04)] transition-all duration-150 hover:border-brand/40 focus:border-brand focus:ring-brand/10 focus:outline-none disabled:cursor-not-allowed disabled:bg-surface-3 disabled:text-muted aria-[invalid=true]:border-danger',
          sizeClasses,
          open && openRing,
        )}
      >
        <span className={cn('min-w-0 flex-1 truncate', displayMuted && 'font-normal text-muted')}>
          {displayLabel}
        </span>
        <ChevronDown
          className={cn(
            'h-4 w-4 shrink-0 text-muted transition-transform duration-200',
            open && 'rotate-180 text-brand',
          )}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          className={cn(
            'absolute z-50 w-max min-w-full max-w-[min(24rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-1.5 shadow-[0_24px_60px_-20px_rgb(61_36_18/0.45),0_8px_20px_-12px_rgb(61_36_18/0.25)] ring-1 ring-black/[0.03]',
            openUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
            alignRight ? 'right-0' : 'left-0',
            menuClassName,
          )}
        >
          {isSearchable && (
            <div className="relative mb-1.5 border-b border-line px-1 pb-2">
              <Search
                className="pointer-events-none absolute top-[1.1rem] left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={handleSearchChange}
                placeholder="Search…"
                aria-label="Search options"
                aria-controls={listboxId}
                aria-activedescendant={highlightIndex >= 0 ? optionId(highlightIndex) : undefined}
                autoComplete="off"
                spellCheck={false}
                className="h-9 w-full rounded-xl bg-surface-2/70 pr-3 pl-8 text-sm font-medium text-ink placeholder:font-normal placeholder:text-muted/70 focus:bg-surface focus:outline-none"
              />
            </div>
          )}

          <div
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-labelledby={ariaLabelledBy}
            className="max-h-64 space-y-0.5 overflow-y-auto overscroll-contain"
          >
            {visibleOptions.length === 0 ? (
              <p className="px-3 py-3 text-center text-xs font-semibold text-muted">No matches found</p>
            ) : (
              visibleGroups.map((group, groupIndex) => (
                <div
                  key={`${group.label || 'options'}-${groupIndex}`}
                  role="group"
                  aria-label={group.label || undefined}
                >
                  {group.label && (
                    <p className="px-2.5 pt-2 pb-1 text-[0.64rem] font-extrabold tracking-[0.14em] text-muted uppercase">
                      {group.label}
                    </p>
                  )}
                  {group.options.map((option) => {
                    const index = visibleOptions.indexOf(option);
                    const selected = option.value === value;
                    const highlighted = index === highlightIndex;
                    return (
                      <div
                        key={option.value}
                        id={optionId(index)}
                        role="option"
                        aria-selected={selected}
                        aria-disabled={option.disabled || undefined}
                        data-highlighted={highlighted ? 'true' : undefined}
                        onPointerMove={() => {
                          if (!option.disabled && index !== highlightIndex) setHighlightIndex(index);
                        }}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          choose(option);
                          triggerRef.current?.focus();
                        }}
                        className={cn(
                          'flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition-colors select-none',
                          option.disabled
                            ? 'cursor-not-allowed text-muted opacity-50'
                            : selected
                              ? 'bg-brand-soft font-extrabold text-brand-strong'
                              : highlighted
                                ? 'bg-surface-3 text-ink'
                                : 'text-ink-soft hover:bg-surface-3 hover:text-ink',
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate">{option.label}</span>
                        {selected && <Check className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />}
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
