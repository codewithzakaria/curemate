import { google } from "googleapis";
import { oauth2Client } from "../config/google.js";

export const createMeetLink = async (req, res) => {
  try {
    const calendar = google.calendar({
      version: "v3",
      auth: oauth2Client,
    });

    const event = {
      summary: "CureMate Consultation",
      description: "Online medical consultation",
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

    res.json({
      success: true,
      meetLink: response.data.hangoutLink,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: error.message });
  }
};
