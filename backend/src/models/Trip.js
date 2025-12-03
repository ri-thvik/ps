const mongoose = require('mongoose');

const TripSchema = new mongoose.Schema({
    riderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', index: true },
    vehicleType: {
        type: String,
        enum: ['bike', 'auto', 'car'],
        required: true
    },
    status: {
        type: String,
        enum: [
            'searching',
            'driver_assigned',
            'driver_arriving',
            'trip_started',
            'trip_completed',
            'cancelled'
        ],
        default: 'searching',
        index: true
    },
    pickup: {
        address: String,
        location: {
            type: { type: String, default: 'Point' },
            coordinates: [Number]
        },
        timestamp: Date
    },
    drop: {
        address: String,
        location: {
            type: { type: String, default: 'Point' },
            coordinates: [Number]
        },
        timestamp: Date
    },
    fare: {
        amount: Number,
        currency: { type: String, default: 'INR' }
    },
    otp: String,
    createdAt: { type: Date, default: Date.now, index: true },
    updatedAt: Date
}, { timestamps: true });

TripSchema.index({ 'pickup.location': '2dsphere' });
TripSchema.index({ 'drop.location': '2dsphere' });

module.exports = mongoose.model('Trip', TripSchema);
