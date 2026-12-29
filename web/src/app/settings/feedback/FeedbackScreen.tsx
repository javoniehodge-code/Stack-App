"use client";

import { FeedbackPage } from "@/components/Feedback";
import PageTop from "../PageTop";
import s from "../Pages.module.css";

/** Settings › Give feedback (Javonie, Dec 29): the feedback form as a Settings page, like the other settings. */
export default function FeedbackScreen() {
  return (
    <>
      <PageTop title="Give feedback" />
      <div className={s.scroll}>
        <FeedbackPage />
      </div>
    </>
  );
}
