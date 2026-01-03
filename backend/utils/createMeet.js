// googleMeet.js
import { google } from "googleapis";
import { oauth2Client } from "../config/google.js";

export const createGoogleMeet = async (summary) => {
  const calendar = google.calendar({
    version: "v3",
    auth: oauth2Client,
  });

  const event = {
    summary,
    start: {
      dateTime: new Date().toISOString(),
      timeZone: "Africa/Casablanca",
    },
    end: {
      dateTime: new Date(Date.now() + 30 * 60000).toISOString(),
      timeZone: "Africa/Casablanca",
    },
    conferenceData: {
      createRequest: {
        requestId: Date.now().toString(),
        conferenceSolutionKey: {
          type: "hangoutsMeet",
        },
      },
    },
  };

  const response = await calendar.events.insert({
    calendarId: "primary",
    resource: event,
    conferenceDataVersion: 1,
  });

  return response.data.hangoutLink;
};
