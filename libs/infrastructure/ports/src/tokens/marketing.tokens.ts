import { InjectionToken } from '@angular/core';
import type {
  ArticlePorts,
  ProgramsPorts,
  PositionReadPorts,
  PositionBodyReadPorts,
  CourseReadPorts,
  CourseBodyReadPorts,
  ShopEventBodyReadPorts,
  ShopEventReadPorts,
  ProgramImageCallPorts,
} from '@creativo/domains/marketing/ports';

export const ARTICLE_PORTS = new InjectionToken<ArticlePorts>('ARTICLE_PORTS');

/** The admin programs page's suite — roles, courses, events, live and saved (`ProgramsPorts`). */
export const PROGRAMS_PORTS = new InjectionToken<ProgramsPorts>(
  'PROGRAMS_PORTS',
);

/** The careers page's roles, live (`PositionReadPorts`). */
export const POSITION_READ_PORTS = new InjectionToken<PositionReadPorts>(
  'POSITION_READ_PORTS',
);

/** A role's description, read when the role is opened (`PositionBodyReadPorts`). */
export const POSITION_BODY_READ_PORTS =
  new InjectionToken<PositionBodyReadPorts>('POSITION_BODY_READ_PORTS');

/** The courses page's courses, live (`CourseReadPorts`). */
export const COURSE_READ_PORTS = new InjectionToken<CourseReadPorts>(
  'COURSE_READ_PORTS',
);

/** A course's description, read when the course is opened (`CourseBodyReadPorts`). */
export const COURSE_BODY_READ_PORTS = new InjectionToken<CourseBodyReadPorts>(
  'COURSE_BODY_READ_PORTS',
);

/** An event's description, read when the event is opened (`ShopEventBodyReadPorts`). */
export const SHOP_EVENT_BODY_READ_PORTS =
  new InjectionToken<ShopEventBodyReadPorts>('SHOP_EVENT_BODY_READ_PORTS');

/** The events page's events on one side of now, live (`ShopEventReadPorts`). */
export const SHOP_EVENT_READ_PORTS = new InjectionToken<ShopEventReadPorts>(
  'SHOP_EVENT_READ_PORTS',
);

/** A description's picture upload (`programImageCallPorts`) — the programs editor's. */
export const PROGRAM_IMAGE_CALL_PORTS =
  new InjectionToken<ProgramImageCallPorts>('PROGRAM_IMAGE_CALL_PORTS');
