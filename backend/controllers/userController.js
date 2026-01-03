import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import validator from "validator";
import userModel from "../models/userModel.js";
import doctorModel from "../models/doctorModel.js";
import appointmentModel from "../models/appointmentModel.js";
import { v2 as cloudinary } from "cloudinary";
import stripe from "stripe";
import razorpay from "razorpay";
import { google } from "googleapis";
import { createGoogleMeet } from "../utils/createMeet.js"; 
// ou "../services/googleMeet.js" selon l’endroit où tu l’as placé


/* ===================== PAYMENT GATEWAYS ===================== */

const stripeInstance = new stripe(process.env.STRIPE_SECRET_KEY);

const razorpayInstance = new razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
});

/* ===================== GOOGLE MEET FUNCTION ===================== */

const createGoogleMeetLink = async () => {
    const auth = new google.auth.JWT(
        process.env.GOOGLE_CLIENT_EMAIL,
        null,
        process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, "\n"),
        ["https://www.googleapis.com/auth/calendar"]
    );

    const calendar = google.calendar({ version: "v3", auth });

    const event = {
        summary: "CureMate Online Consultation",
        description: "Consultation médicale via Google Meet",
        start: {
            dateTime: new Date().toISOString(),
            timeZone: "Africa/Casablanca",
        },
        end: {
            dateTime: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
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

/* ===================== AUTH ===================== */

const registerUser = async (req, res) => {
    try {
        const { name, email, password } = req.body;

        if (!name || !email || !password) {
            return res.json({ success: false, message: "Missing Details" });
        }

        if (!validator.isEmail(email)) {
            return res.json({ success: false, message: "Invalid Email" });
        }

        if (password.length < 8) {
            return res.json({ success: false, message: "Weak Password" });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const user = await new userModel({
            name,
            email,
            password: hashedPassword,
        }).save();

        const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET);
        res.json({ success: true, token });
    } catch (error) {
        res.json({ success: false, message: error.message });
    }
};

const loginUser = async (req, res) => {
    try {
        const { email, password } = req.body;
        const user = await userModel.findOne({ email });

        if (!user) {
            return res.json({ success: false, message: "User not found" });
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.json({ success: false, message: "Invalid Credentials" });
        }

        const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET);
        res.json({ success: true, token });
    } catch (error) {
        res.json({ success: false, message: error.message });
    }
};

/* ===================== PROFILE ===================== */

const getProfile = async (req, res) => {
    try {
        const { userId } = req.body;
        const userData = await userModel.findById(userId).select("-password");
        res.json({ success: true, userData });
    } catch (error) {
        res.json({ success: false, message: error.message });
    }
};

const updateProfile = async (req, res) => {
    try {
        const { userId, name, phone, address, dob, gender } = req.body;
        const imageFile = req.file;

        await userModel.findByIdAndUpdate(userId, {
            name,
            phone,
            address: JSON.parse(address),
            dob,
            gender,
        });

        if (imageFile) {
            const upload = await cloudinary.uploader.upload(imageFile.path, {
                resource_type: "image",
            });

            await userModel.findByIdAndUpdate(userId, {
                image: upload.secure_url,
            });
        }

        res.json({ success: true, message: "Profile Updated" });
    } catch (error) {
        res.json({ success: false, message: error.message });
    }
};

/* ===================== APPOINTMENT + GOOGLE MEET ===================== */

const bookAppointment = async (req, res) => {
    try {
        const { userId, docId, slotDate, slotTime } = req.body;

        const doctor = await doctorModel.findById(docId).select("-password");
        if (!doctor.available) {
            return res.json({ success: false, message: "Doctor Not Available" });
        }

        let slots = doctor.slots_booked;

        if (slots[slotDate]?.includes(slotTime)) {
            return res.json({ success: false, message: "Slot Already Booked" });
        }

        slots[slotDate] = slots[slotDate] || [];
        slots[slotDate].push(slotTime);

        const userData = await userModel.findById(userId).select("-password");

        // ✅ Générer le lien Google Meet avec un titre
        const meetLink = await createGoogleMeet(`Appointment with Dr. ${doctor.name}`);

        if (!meetLink) {
            return res.json({ success: false, message: "Failed to create Google Meet link" });
        }

        const appointment = await new appointmentModel({
            userId,
            docId,
            userData,
            docData: doctor,
            amount: doctor.fees,
            slotDate,
            slotTime,
            date: Date.now(),
            meetLink,
        }).save();

        await doctorModel.findByIdAndUpdate(docId, { slots_booked: slots });

        res.json({
            success: true,
            message: "Appointment Booked",
            meetLink,
        });
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: error.message });
    }
};


const listAppointment = async (req, res) => {
    try {
        const { userId } = req.body;
        const appointments = await appointmentModel.find({ userId });
        res.json({ success: true, appointments });
    } catch (error) {
        res.json({ success: false, message: error.message });
    }
};

const cancelAppointment = async (req, res) => {
    try {
        const { userId, appointmentId } = req.body;

        const appointment = await appointmentModel.findById(appointmentId);
        if (appointment.userId !== userId) {
            return res.json({ success: false, message: "Unauthorized" });
        }

        appointment.cancelled = true;
        await appointment.save();

        res.json({ success: true, message: "Appointment Cancelled" });
    } catch (error) {
        res.json({ success: false, message: error.message });
    }
};

// API to make payment of appointment using razorpay
const paymentRazorpay = async (req, res) => {
    try {

        const { appointmentId } = req.body
        const appointmentData = await appointmentModel.findById(appointmentId)

        if (!appointmentData || appointmentData.cancelled) {
            return res.json({ success: false, message: 'Appointment Cancelled or not found' })
        }

        // creating options for razorpay payment
        const options = {
            amount: appointmentData.amount * 100,
            currency: process.env.CURRENCY,
            receipt: appointmentId,
        }

        // creation of an order
        const order = await razorpayInstance.orders.create(options)

        res.json({ success: true, order })

    } catch (error) {
        console.log(error)
        res.json({ success: false, message: error.message })
    }
}

// API to verify payment of razorpay
const verifyRazorpay = async (req, res) => {
    try {
        const { razorpay_order_id } = req.body
        const orderInfo = await razorpayInstance.orders.fetch(razorpay_order_id)

        if (orderInfo.status === 'paid') {
            await appointmentModel.findByIdAndUpdate(orderInfo.receipt, { payment: true })
            res.json({ success: true, message: "Payment Successful" })
        }
        else {
            res.json({ success: false, message: 'Payment Failed' })
        }
    } catch (error) {
        console.log(error)
        res.json({ success: false, message: error.message })
    }
}

// API to make payment of appointment using Stripe
const paymentStripe = async (req, res) => {
    try {

        const { appointmentId } = req.body
        const { origin } = req.headers

        const appointmentData = await appointmentModel.findById(appointmentId)

        if (!appointmentData || appointmentData.cancelled) {
            return res.json({ success: false, message: 'Appointment Cancelled or not found' })
        }

        const currency = process.env.CURRENCY.toLocaleLowerCase()

        const line_items = [{
            price_data: {
                currency,
                product_data: {
                    name: "Appointment Fees"
                },
                unit_amount: appointmentData.amount * 100
            },
            quantity: 1
        }]

        const session = await stripeInstance.checkout.sessions.create({
            success_url: `${origin}/verify?success=true&appointmentId=${appointmentData._id}`,
            cancel_url: `${origin}/verify?success=false&appointmentId=${appointmentData._id}`,
            line_items: line_items,
            mode: 'payment',
        })

        res.json({ success: true, session_url: session.url });

    } catch (error) {
        console.log(error)
        res.json({ success: false, message: error.message })
    }
}

const verifyStripe = async (req, res) => {
    try {

        const { appointmentId, success } = req.body

        if (success === "true") {
            await appointmentModel.findByIdAndUpdate(appointmentId, { payment: true })
            return res.json({ success: true, message: 'Payment Successful' })
        }

        res.json({ success: false, message: 'Payment Failed' })

    } catch (error) {
        console.log(error)
        res.json({ success: false, message: error.message })
    }

}

export {
    loginUser,
    registerUser,
    getProfile,
    updateProfile,
    bookAppointment,
    listAppointment,
    cancelAppointment,
    paymentRazorpay,
    verifyRazorpay,
    paymentStripe,
    verifyStripe
}