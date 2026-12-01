import { useEffect, useRef, useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { useSchools } from '../context/SchoolContext';
import { strings } from '../strings/en';

export function SchoolSwitcher() {
  const { memberships, activeSchool, selectSchool } = useSchools();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  if (!activeSchool) {
    return null;
  }

  const canSwitch = memberships.length > 1;
  const roleLabel = strings.roles[activeSchool.role];

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={!canSwitch}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={strings.nav.switchSchool}
        onClick={() => canSwitch && setOpen((prev) => !prev)}
        className={`w-full min-h-touch px-space-sm py-space-sm rounded-control bg-background border border-border flex items-center justify-between gap-space-sm text-left transition-colors duration-state-change ${
          canSwitch ? 'hover:bg-muted-surface cursor-pointer' : 'cursor-default'
        }`}
      >
        <div className="min-w-0">
          <p className="text-label-md text-text truncate">{activeSchool.schoolName}</p>
          <p className="text-label-md text-text-muted truncate">{roleLabel}</p>
        </div>
        {canSwitch ? (
          <ChevronsUpDown className="w-space-md h-space-md text-text-muted shrink-0" aria-hidden="true" />
        ) : null}
      </button>

      {open && canSwitch ? (
        <div
          role="listbox"
          aria-label={strings.nav.schoolsHeading}
          className="absolute left-0 right-0 mt-space-xs z-30 bg-surface border border-border rounded-card p-space-xs flex flex-col gap-space-xs"
        >
          {memberships.map((membership) => {
            const isSelected = membership.schoolId === activeSchool.schoolId;
            return (
              <button
                key={membership.schoolId}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  selectSchool(membership.schoolId);
                  setOpen(false);
                }}
                className={`w-full min-h-touch px-space-sm py-space-sm rounded-control flex items-center justify-between gap-space-sm text-left transition-colors duration-state-change ${
                  isSelected
                    ? 'bg-primary-soft text-primary'
                    : 'text-text hover:bg-background'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-label-md truncate">{membership.schoolName}</p>
                  <p className="text-label-md text-text-muted truncate">
                    {strings.roles[membership.role]}
                  </p>
                </div>
                {isSelected ? (
                  <Check className="w-space-md h-space-md text-primary shrink-0" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
