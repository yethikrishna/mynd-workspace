# Google OAuth verification demo

This runbook is for the production Google Cloud project `redakt-507419` and
the restricted Gmail scope `https://www.googleapis.com/auth/gmail.modify`.

Google's September 2026 review accepted Redakt's home page, privacy policy,
branding, requested data access, and least-privilege justification. The only
failed verification item was **App functionality**: the submitted 45-second
video did not show enough of the OAuth flow or the Gmail client features that
use the requested scope.

## Recording environment

- Record a clean browser window at 1080p or higher. Keep the address bar visible.
- Use the same Redakt name, logo, home page, privacy policy, and terms submitted
  for production verification.
- Set `GOOGLE_CTA_ENABLED=true` for the production Redakt service so the video
  uses the exact OAuth application submitted for verification. The unverified
  app warning is expected until Google approves the submission.
- Verify that production is fully styled, healthy, and using the current build
  before recording. Use staging for rehearsal only.
- Use a dedicated Gmail test mailbox containing only synthetic demonstration
  messages. Do not expose personal mail, contacts, notifications, or account
  switcher entries.
- Revoke the test mailbox's existing Redakt grant immediately before recording
  so the complete consent flow and every requested permission appear.
- Set the Google consent screen language to English before showing it.
- Do not edit around the consent screen. The reviewer must be able to follow one
  continuous end-to-end authorization and product flow.

## Required shot list

Aim for a clear 4-6 minute recording. Narrate each scope-dependent action.

1. **Redakt identity (0:00)**
   - Show the Redakt landing page and visible `redakt.app` links to the privacy
     policy and terms.
   - Keep the visible origin on `redakt.app` throughout the Redakt portions.
2. **Start Gmail onboarding (0:20)**
   - Open the production onboarding page.
   - Choose Gmail or **Continue with Google**.
3. **Complete OAuth consent (0:40)**
   - Show the Google account chooser and any unverified-app warning.
   - Show the entire English consent screen, the Redakt app name, and the Gmail
     permission. Scroll if needed; pause long enough for the text to be read.
   - Accept the grant and show the redirect back to Redakt.
4. **Confirm the connection (1:30)**
   - Show the connected Gmail address in Redakt's account settings.
   - Explain that Gmail remains the source of truth and Redakt stores the OAuth
     grant and synchronization metadata, not mailbox bodies or attachments.
5. **Read and organize mail (1:50)**
   - Open the Gmail inbox, open a synthetic message, and download or preview a
     harmless test attachment.
   - Mark the message unread, apply a Gmail label, archive it, and restore or
     locate it in the appropriate view.
6. **Draft and send mail (3:00)**
   - Compose a message to a second controlled test address.
   - Save it as a draft, open it from Drafts, then send it.
   - Show the sent message in Redakt and receipt in the controlled destination.
7. **User control (4:20)**
   - Return to **Settings -> Email accounts** and show the Gmail disconnect
     control without activating it.
   - Briefly show the privacy-policy sections covering Google data, revocation,
     retention, and Limited Use.
8. **Scope summary (5:00)**
   - Close by stating that `gmail.modify` is used for the demonstrated read,
     draft, send, label, archive, spam, and trash behavior and does not grant
     immediate permanent deletion.

## Scope-to-feature map

<!-- markdownlint-disable MD013 -->

| Requested scope | Show in the video |
| --- | --- |
| `openid` | Complete Google sign-in and return to the Redakt account. |
| `userinfo.email` | Show the connected Gmail address in account settings. |
| `userinfo.profile` | Show the Google-backed Redakt account identity. |
| `gmail.modify` | Read a message; manage unread state, labels, and archive; save a draft; send mail. |

<!-- markdownlint-enable MD013 -->

## YouTube metadata

Use an **Unlisted** video and keep it available throughout review.

### Title

```text
Redakt Gmail OAuth verification demo - gmail.modify
```

### Description

```text
End-to-end demonstration for the Redakt OAuth verification submission.

This video shows the complete Google OAuth grant in English and the Redakt
features that use https://www.googleapis.com/auth/gmail.modify: reading Gmail,
managing unread state and labels, archiving, saving a draft, and sending mail.
It also shows the connected-account and disconnect controls.

The recording uses the production Redakt OAuth application submitted for
verification and a dedicated synthetic test mailbox. The unverified-app warning
shown in the video is expected while Google's review is in progress.

Chapters:
00:00 Redakt identity and legal links
00:20 Start Gmail onboarding
00:40 Full Google OAuth consent flow
01:30 Connected Gmail account
01:50 Read and organize Gmail
03:00 Draft and send Gmail
04:20 Disconnect and privacy controls
05:00 Scope summary
```

## Pre-submission checks

- The video shows one continuous, end-to-end OAuth grant and Gmail workflow.
- The consent screen is English and every requested scope is legible.
- The app name and branding match the production verification submission.
- Every `gmail.modify` capability claimed in the justification is demonstrated.
- No personal or customer data appears anywhere in the recording.
- The video is Unlisted, not Private, and plays while signed out of YouTube.
- The YouTube description explains why the isolated staging environment is used.
- The new video URL replaces the rejected URL in **Data Access**.
- The saved URL is rechecked in **Verification Center** before resubmission.
- The final resubmission is made only after the uploaded video finishes
  processing at 1080p and its chapters and description are visible.
