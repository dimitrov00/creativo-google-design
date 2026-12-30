import {
  EndMinute,
  LocalDate,
  LocationId,
  MinuteOfDay,
  ResourceDayId,
  ServiceId,
  StoredFields,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/** A bounded pool of interchangeable units. One matching service occupies
 * one unit through setup, service and cleanup. Names are public shop data. */
export type SharedResource = {
  readonly label: string;
  readonly units: number;
  readonly serviceIds: readonly ServiceId[];
};

const MAX_GROUPS = 12;
const MAX_UNITS = 100;
export const SharedResource = {
  MAX_GROUPS,
  MAX_UNITS,
  read(raw: unknown): readonly SharedResource[] | null {
    if (!Array.isArray(raw) || raw.length > MAX_GROUPS) return null;
    const groups: SharedResource[] = [];
    const names: string[] = [];
    for (const entry of raw) {
      const label = StoredFields.field(entry, 'label');
      const units = StoredFields.field(entry, 'units');
      const serviceIds = StoredFields.field(entry, 'serviceIds');
      if (
        typeof label !== 'string' ||
        !label.trim() ||
        label.length > 50 ||
        names.includes(label.trim().toLowerCase()) ||
        !StoredFields.isCount(units) ||
        units < 1 ||
        units > MAX_UNITS ||
        !Array.isArray(serviceIds) ||
        serviceIds.length === 0 ||
        serviceIds.length > 100 ||
        !serviceIds.every(ServiceId.is) ||
        serviceIds.some((id, i) => serviceIds.indexOf(id) !== i)
      )
        return null;
      names.push(label.trim().toLowerCase());
      groups.push({
        label: label.trim(),
        units,
        serviceIds: [...serviceIds].sort(),
      });
    }
    return groups;
  },
  validDay(raw: unknown): boolean {
    const locationId = StoredFields.field(raw, 'locationId');
    const localDate = StoredFields.field(raw, 'localDate');
    const blocks = StoredFields.field(raw, 'blocks');
    if (
      !LocationId.is(locationId) ||
      !LocalDate.is(localDate) ||
      StoredFields.field(raw, 'id') !==
        ResourceDayId.forDay(locationId, localDate) ||
      !UtcEpochMs.is(StoredFields.field(raw, 'utcEpochMs')) ||
      !StoredFields.isCount(StoredFields.field(raw, 'resourceRevision')) ||
      !Array.isArray(blocks)
    )
      return false;
    for (const block of blocks) {
      const index = StoredFields.field(block, 'resourceIndex');
      const start = StoredFields.field(block, 'startMinutes');
      const end = StoredFields.field(block, 'endMinutes');
      if (
        !StoredFields.isCount(index) ||
        index >= MAX_GROUPS ||
        !MinuteOfDay.is(start) ||
        !EndMinute.is(end) ||
        start >= end
      )
        return false;
    }
    return true;
  },
} as const;
export namespace SharedResource {
  export type Block = {
    readonly resourceIndex: number;
    readonly startMinutes: MinuteOfDay;
    readonly endMinutes: EndMinute;
  };
}
