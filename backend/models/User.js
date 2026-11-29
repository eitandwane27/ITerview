const mongoose = require("mongoose");
const { VALID_ROLES } = require("../config/roleConfig");
const { DEFAULT_INTERVIEWER_VOICE, INTERVIEWER_VOICES } = require("../config/interviewerVoices");

const userSchema = new mongoose.Schema({
  // We use the ID provided by Firebase as our main link
  firebaseUid: {
    type: String,
    required: true,
    unique: true,
  },
  email: {
    type: String,
    required: true,
  },

  displayName: {
    type: String,
    default: "",
  },

  officialName: {
    type: String,
    trim: true,
    maxlength: 160,
    select: false,
  },

  avatar: {
    type: String,
    enum: ["robot", "fox", "cat", "frog", "penguin", "bear", "rabbit", "owl"],
    default: "fox",
  },

  interviewerVoice: {
    type: String,
    enum: INTERVIEWER_VOICES,
    default: DEFAULT_INTERVIEWER_VOICE,
  },

  appReview: new mongoose.Schema({
    rating: { type: Number, required: true, enum: [1, 2, 3, 4, 5] },
    comment: { type: String, required: true, trim: true, maxlength: 500 },
    submittedAt: { type: Date, required: true },
  }, { _id: false }),

  role: {
    type: String,
    enum: VALID_ROLES,
    default: null,
  },

  difficulty: {
    type: String,
    enum: ["easy", "medium", "hard"],
    default: "easy",
  },

  unlockedDifficulty: {
    type: String,
    enum: ["easy", "medium", "hard"],
    default: "easy",
  },

  focusArea: {
    type: String,
    enum: ["auto", "clarity", "correctness", "completeness", "star"],
    default: "auto",
  },

  // Stores the pre-test Likert Scale baseline (H₀₂)
  // Shape mirrors the LikertScale.jsx payload:
  //   preConfidenceAnswers: [{ questionId: "q1", score: 3 }, ...]
  //   confidenceScore: sum of five answers on the recorded response scale
  preConfidenceAnswers: {
    type: [
      {
        questionId: { type: String },
        score: { type: Number },
      },
    ],
    default: [],
  },
  confidenceScore: { type: Number, default: null },
  confidenceScaleMax: { type: Number },

  // Stores the post-test Likert Scale scores (H₀₂ comparison)
  // Shape mirrors preConfidenceAnswers
  postConfidenceAnswers: {
    type: [
      {
        questionId: { type: String },
        score: { type: Number },
      },
    ],
    default: [],
  },
  postConfidenceScore: { type: Number, default: null },
  postConfidenceScaleMax: { type: Number },

  // Capped rolling 20-session practice history log
  practiceHistory: {
    type: [
      {
        attemptNumber: { type: Number },
        attemptId: { type: String },
        completedAt: { type: Date, default: Date.now },
        role: { type: String },
        difficulty: { type: String },
        focusArea: { type: String },
        overallScorePercentage: { type: Number },
        setScores: {
          set1: Number,
          set2: Number,
          set3: Number,
        },
        threeCBreakdown: {
          clarity: Number,
          correctness: Number,
          completeness: Number,
          averageOutOf5: Number,
          averageOutOf10: Number,
        },
        starBreakdown: {
          situation: Number,
          action: Number,
          result: Number,
        },
        weaknessTag: { type: String },
      },
    ],
    default: [],
  },

  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// This creates the "users" collection inside your iterview_official database
module.exports = mongoose.model("User", userSchema);
