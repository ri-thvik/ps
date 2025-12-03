const redis = require('../config/redis');
const Driver = require('../models/Driver');
const Trip = require('../models/Trip');
const logger = require('../utils/logger');

// Store trip to rider socket mapping
const tripToRiderSocket = new Map();

module.exports = (io) => {
    io.on('connection', (socket) => {
        logger.info(`New client connected: ${socket.id}`);

        // Join a room (e.g., 'driver:123', 'rider:456')
        socket.on('join', (room) => {
            socket.join(room);
            logger.info(`Socket ${socket.id} joined room ${room}`);
        });

        // Driver Location Update
        socket.on('location:update', async (data) => {
            // data: { driverId, lat, lng, bearing, speed }
            try {
                // Store location in Redis with TTL (5 minutes) - if Redis is available
                if (redis) {
                    try {
                        await redis.setex(
                            `driver:location:${data.driverId}`,
                            300,
                            JSON.stringify({
                                lat: data.lat,
                                lng: data.lng,
                                bearing: data.bearing || 0,
                                speed: data.speed || 0,
                                timestamp: Date.now()
                            })
                        );
                    } catch (err) {
                        logger.warn('Redis cache failed:', err.message);
                    }
                }

                // Update MongoDB driver location
                await Driver.findOneAndUpdate(
                    { _id: data.driverId },
                    {
                        location: {
                            type: 'Point',
                            coordinates: [data.lng, data.lat],
                            lastUpdate: Date.now()
                        }
                    }
                );

                // Find active trip for this driver and broadcast to rider
                const activeTrip = await Trip.findOne({
                    driverId: data.driverId,
                    status: { $in: ['driver_assigned', 'driver_arrived', 'trip_started'] }
                });

                if (activeTrip) {
                    io.to(`rider:${activeTrip.riderId}`).emit('driver:location', {
                        lat: data.lat,
                        lng: data.lng,
                        bearing: data.bearing,
                        speed: data.speed
                    });
                }

            } catch (err) {
                logger.error(`Socket error: ${err.message}`);
            }
        });

        // Ride Request
        socket.on('ride:request', async (data) => {
            // data: { tripId, pickup, drop, fare, rider }
            try {
                logger.info(`Ride requested: ${data.tripId}`);

                // Store the socket ID for this trip
                tripToRiderSocket.set(data.tripId, socket.id);

                // Find nearby online drivers
                const nearbyDrivers = await Driver.find({
                    status: 'online',
                    location: {
                        $near: {
                            $geometry: {
                                type: 'Point',
                                coordinates: [data.pickup.lng, data.pickup.lat]
                            },
                            $maxDistance: 5000 // 5km radius
                        }
                    }
                }).limit(5);

                logger.info(`Found ${nearbyDrivers.length} nearby drivers`);

                if (nearbyDrivers.length > 0) {
                    // Send request to the first driver (simplest matching algorithm)
                    const driver = nearbyDrivers[0];

                    // Emit to specific driver
                    io.to(`driver:${driver._id}`).emit('ride:request', {
                        _id: data.tripId,
                        tripId: data.tripId,
                        pickup: data.pickup,
                        drop: data.drop,
                        fare: data.fare,
                        rider: data.rider
                    });

                    logger.info(`Sent request to driver ${driver._id}`);
                } else {
                    // Notify rider no drivers found
                    socket.emit('ride:no_drivers', { message: 'No drivers nearby' });
                }
            } catch (err) {
                logger.error(`Matching error: ${err.message}`);
                socket.emit('ride:error', { message: 'Error finding drivers' });
            }
        });

        // Driver Response (Accept/Reject)
        socket.on('ride:accept', async (data) => {
            // data: { tripId, driverId, driver }
            try {
                logger.info(`Driver ${data.driverId} accepted trip ${data.tripId}`);

                // Get the trip to find rider
                const trip = await Trip.findById(data.tripId).populate('riderId').populate('driverId');

                if (trip) {
                    // Notify rider via their socket room
                    io.to(`rider:${trip.riderId._id}`).emit('trip:driver_assigned', {
                        tripId: data.tripId,
                        status: 'driver_assigned',
                        driver: {
                            _id: trip.driverId._id,
                            name: trip.driverId.userId?.name || 'Driver',
                            rating: trip.driverId.metrics?.avgRating || 5.0,
                            vehicleModel: trip.driverId.vehicleModel,
                            vehicleNumber: trip.driverId.vehicleNumber,
                            phone: trip.driverId.userId?.phone
                        },
                        otp: trip.otp
                    });

                    logger.info(`Notified rider ${trip.riderId._id} of driver assignment`);
                }

            } catch (err) {
                logger.error(`Accept error: ${err.message}`);
            }
        });

        // Trip Status Update
        socket.on('trip:status_update', async (data) => {
            // data: { tripId, status }
            try {
                const trip = await Trip.findById(data.tripId);

                if (trip) {
                    // Broadcast to both rider and driver
                    io.to(`rider:${trip.riderId}`).emit('trip:status_changed', {
                        tripId: data.tripId,
                        status: data.status
                    });

                    io.to(`driver:${trip.driverId}`).emit('trip:status_changed', {
                        tripId: data.tripId,
                        status: data.status
                    });

                    logger.info(`Trip ${data.tripId} status updated to ${data.status}`);
                }
            } catch (err) {
                logger.error(`Status update error: ${err.message}`);
            }
        });

        socket.on('disconnect', () => {
            logger.info(`Client disconnected: ${socket.id}`);

            // Clean up trip mapping
            for (const [tripId, socketId] of tripToRiderSocket.entries()) {
                if (socketId === socket.id) {
                    tripToRiderSocket.delete(tripId);
                }
            }
        });
    });
};
