import express from "express";
import { oauth2Client } from "../config/google.js";

const router = express.Router();

router.get("/auth", (req, res) => {
  const url = oauth2Client.generateAuthUrl({
    access_type: "offline",
    scope: ["https://www.googleapis.com/auth/calendar"],
  });
  res.redirect(url);
});

router.get("/callback", async (req, res) => {
  const { code } = req.query;

  const { tokens } = await oauth2Client.getToken(code);
  oauth2Client.setCredentials(tokens);

  // 👉 sauvegarder tokens (DB ou session)
  res.send("Google Connected Successfully");
});

export default router;
