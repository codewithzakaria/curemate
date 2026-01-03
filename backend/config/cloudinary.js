import { v2 as cloudinary } from "cloudinary";

const connectCloudinary = () => {
  try {
    cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
    });

    console.log("☁️ Cloudinary configured");
  } catch (error) {
    console.error("Cloudinary config error:", error.message);
  }
};

export default connectCloudinary;
