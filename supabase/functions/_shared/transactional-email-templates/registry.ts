/// <reference types="npm:@types/react@19.3.0" />
import * as React from "npm:react@19.3.1";

export interface TemplateEntry {
  component: React.ComponentType<any>;
  subject: string | ((data: Record<string, any>) => string);
  to?: string;
  /** Where a reply goes, for an email that asks the reader to reply. */
  replyTo?: string;
  displayName?: string;
  previewData?: Record<string, any>;
}

import { template as registrationConfirmation } from "./registration-confirmation.tsx";
import { template as groupRegistrationConfirmation } from "./group-registration-confirmation.tsx";
import { template as privateRegistrationConfirmation } from "./private-registration-confirmation.tsx";
import { template as kidsRegistrationConfirmation } from "./kids-registration-confirmation.tsx";
import { template as bookingConfirmation } from "./booking-confirmation.tsx";
import { template as bookingReminder } from "./booking-reminder.tsx";
import { template as bookingCancelled } from "./booking-cancelled.tsx";
import { template as bookingRescheduled } from "./booking-rescheduled.tsx";
import { template as lessonDoneCheck } from "./lesson-done-check.tsx";
import { template as lessonAppealOwner } from "./lesson-appeal-owner.tsx";
import { template as lessonAppealDecision } from "./lesson-appeal-decision.tsx";
import { template as trialFollowup } from "./trial-followup.tsx";
import { template as adminNewRegistration } from "./admin-new-registration.tsx";
import { template as adminTrialBookingFailed } from "./admin-trial-booking-failed.tsx";
import { template as adminBooking } from "./admin-booking.tsx";
import { template as groupConfirmed } from "./group-confirmed.tsx";
import { template as gdprErasureRequest } from "./gdpr-erasure-request.tsx";
import { template as arabiziCheatSheet } from "./arabizi-cheat-sheet.tsx";
import { template as expresiiLibaneze } from "./expresii-libaneze.tsx";
import { template as plan30Zile } from "./plan-30-zile.tsx";
import { template as groupSeatHold } from "./group-seat-hold.tsx";
import { template as adminGroupOverCapacity } from "./admin-group-over-capacity.tsx";
import { template as creditExpiryReminder } from "./credit-expiry-reminder.tsx";
import { template as cancelRequestReceived } from "./cancel-request-received.tsx";
import { template as adminCancelRequest } from "./admin-cancel-request.tsx";
import { template as adminContactMessage } from "./admin-contact-message.tsx";
import { template as contactConfirmation } from "./contact-confirmation.tsx";
import { template as bookingsAccess } from "./bookings-access.tsx";
import { template as trialSlotTaken } from "./trial-slot-taken.tsx";

export const TEMPLATES: Record<string, TemplateEntry> = {
  "registration-confirmation": registrationConfirmation,
  "group-registration-confirmation": groupRegistrationConfirmation,
  "private-registration-confirmation": privateRegistrationConfirmation,
  "kids-registration-confirmation": kidsRegistrationConfirmation,
  "booking-confirmation": bookingConfirmation,
  "booking-reminder": bookingReminder,
  "booking-cancelled": bookingCancelled,
  "booking-rescheduled": bookingRescheduled,
  "lesson-done-check": lessonDoneCheck,
  "lesson-appeal-owner": lessonAppealOwner,
  "lesson-appeal-decision": lessonAppealDecision,
  "trial-followup": trialFollowup,
  "admin-new-registration": adminNewRegistration,
  "admin-trial-booking-failed": adminTrialBookingFailed,
  "admin-booking": adminBooking,
  "group-confirmed": groupConfirmed,
  "gdpr-erasure-request": gdprErasureRequest,
  "arabizi-cheat-sheet": arabiziCheatSheet,
  "expresii-libaneze": expresiiLibaneze,
  "plan-30-zile": plan30Zile,
  "group-seat-hold": groupSeatHold,
  "admin-group-over-capacity": adminGroupOverCapacity,
  "credit-expiry-reminder": creditExpiryReminder,
  "cancel-request-received": cancelRequestReceived,
  "admin-cancel-request": adminCancelRequest,
  "admin-contact-message": adminContactMessage,
  "contact-confirmation": contactConfirmation,
  "bookings-access": bookingsAccess,
  "trial-slot-taken": trialSlotTaken,
};
