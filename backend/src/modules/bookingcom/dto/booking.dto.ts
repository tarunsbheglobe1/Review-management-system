export interface HotelConfigDto {
  id: string;
  hotelId: string;
  bookingHotelId: string;
  usernameMasked: string;
  hasCredentials: boolean;
  environment: string;
  apiBaseUrl: string | null;
  apiEnabled: boolean;
  autoSyncEnabled: boolean;
  reviewSyncEnabled: boolean;
  replyEnabled: boolean;
  lastSyncAt: Date | null;
  lastSuccessfulSyncAt: Date | null;
  lastError: string | null;
  healthStatus: string | null;
}

export interface DashboardStatsDto {
  overallScore: number;
  totalReviews: number;
  averageRating: number;
  starBuckets: Record<"1" | "2" | "3" | "4" | "5", number>;
  positiveReviews: number;
  negativeReviews: number;
  unansweredReviews: number;
  repliedReviews: number;
  todayReviews: number;
  weekReviews: number;
  monthReviews: number;
  replyRatePercent: number;
}
