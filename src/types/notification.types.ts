/** The push kinds the app opens: a registration decision, or a followed Business's new Ganap. */
export type NotificationType = NotificationData['type'];

/** Registration states that can be delivered by a registration-status notification. */
export type RegistrationStatusNotificationStatus = 'REGISTERED' | 'WAITLISTED' | 'REJECTED';

/** Validated data carried by a registration-status notification. */
export interface RegistrationStatusNotificationData {
  type: 'REGISTRATION_STATUS_UPDATED';
  notificationId?: string;
  registrationId?: string;
  ganapId: string;
  registrationStatus: RegistrationStatusNotificationStatus;
}

/** Validated data of the push a followed Business's new Ganap sends (`feature_business_follow`). */
export interface BusinessNewGanapNotificationData {
  type: 'BUSINESS_NEW_GANAP';
  notificationId?: string;
  ganapId: string;
  businessId?: string;
}

/** Validated data of any push the app opens; every kind opens its Ganap. */
export type NotificationData = RegistrationStatusNotificationData | BusinessNewGanapNotificationData;
