/**
 * Desktop content width for the member area. The shell app bar and every member
 * page share it so the horizontal nav lines up with the page content on `md+`.
 * Mobile keeps its narrower 720px cap.
 */
export const MEMBER_CONTENT_MAX_WIDTH = 1120;

/** Responsive max width for a member page container. */
export const memberContentMaxWidth = { xs: 720, md: MEMBER_CONTENT_MAX_WIDTH } as const;
