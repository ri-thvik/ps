const express = require('express');
const { createTrip, getTrip, acceptTrip, rejectTrip, updateTripStatus } = require('../controllers/tripController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.post('/', protect, createTrip);
router.get('/:id', protect, getTrip);
router.post('/:id/accept', protect, acceptTrip);
router.post('/:id/reject', protect, rejectTrip);
router.put('/:id/status', protect, updateTripStatus);

module.exports = router;
