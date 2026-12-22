/**
 * 서버 자동 실행 시각(KST). 화면에 나오는 시각은 모두 여기서 가져온다.
 * 원본은 mint-server `app/workers/celery_app.py`의 beat_schedule이다. 서버 시각을 바꾸면 이 파일도 바꾼다.
 */
export const SERVER_SCHEDULE = {
  /** purge-stale-discovery-posts */
  cleanup: '04:30',
  /** crawl-all-sources */
  crawlAll: '05:00',
  /** daily-discovery-pipeline */
  discovery: '06:00',
  /** community-discovery-pipeline */
  community: '07:00',
  /** generate-daily-report */
  dailyReport: '08:00',
  /** generate-personal-reports */
  personalReports: '08:10',
  /** generate-weekly-reports (월요일) */
  weeklyReport: '09:00',
} as const
