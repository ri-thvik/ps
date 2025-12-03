// ==================== CONFIGURATION ====================
const API_URL = 'http://localhost:5000/api';
const LOCATIONIQ_API_KEY = 'pk.820d1471b959afd8c2aa4df67dcee3ce';
let socket;
let token = localStorage.getItem('driverToken');
let driver = null;
let isOnline = false;
let currentRequest = null;
let currentTrip = null;
let acceptTimer = null;
let tripState = 'idle'; // idle, going_to_pickup, waiting_for_rider, in_trip
let locationInterval = null;
let map = null;
let driverMarker = null;

// Stats
let todayEarnings = 0;
let todayTrips = 0;
let onlineHours = 0;

// ==================== INITIALIZATION ====================
document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        document.getElementById('splash-screen').style.display = 'none';

        if (token) {
            verifyToken();
        } else {
            showAuthScreen();
        }
    }, 2000);
});

// ==================== AUTH FUNCTIONS ====================
function showAuthScreen() {
    document.getElementById('auth-screen').style.display = 'block';
}

function showMainScreen() {
    document.getElementById('auth-screen').style.display = 'none';
    document.getElementById('main-screen').style.display = 'block';
    initSocket();
    updateStats();

    // Initialize map after screen is visible
    setTimeout(() => {
        initDriverMap();
    }, 100);
}

async function verifyToken() {
    try {
        const res = await fetch(`${API_URL}/auth/me`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();

        if (data.success) {
            // Now fetch driver profile
            const driverRes = await fetch(`${API_URL}/drivers/me`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const driverData = await driverRes.json();

            if (driverData.success) {
                driver = driverData.data;
                updateDriverInfo();
                showMainScreen();
            } else {
                // User is logged in but not a driver
                console.warn('User is not a driver or profile missing');
                localStorage.removeItem('driverToken');
                showAuthScreen();
            }
        } else {
            localStorage.removeItem('driverToken');
            showAuthScreen();
        }
    } catch (err) {
        console.error(err);
        localStorage.removeItem('driverToken');
        showAuthScreen();
    }
}

async function handleLogin() {
    const phone = document.getElementById('phone').value;
    const nameInput = document.getElementById('name');
    const nameGroup = document.getElementById('name-group');
    const authBtn = document.getElementById('auth-btn');

    if (!phone || phone.length < 10) {
        alert('Please enter a valid phone number');
        return;
    }

    // Check if name field is visible (registration mode)
    const isRegistration = nameGroup.style.display === 'block' || nameGroup.style.display === '';
    const name = nameInput.value;

    if (isRegistration && name) {
        // Registration Flow
        console.log('Starting driver registration...');
        try {
            // Register user
            const userRes = await fetch(`${API_URL}/auth/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone, name, role: 'driver' })
            });
            const userData = await userRes.json();
            console.log('User registration response:', userData);

            if (userData.success) {
                token = userData.token;
                localStorage.setItem('driverToken', token);

                // Onboard as driver
                console.log('Onboarding driver...');
                const driverRes = await fetch(`${API_URL}/drivers/onboard`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        vehicleType: 'auto',
                        vehicleModel: 'Default Auto',
                        vehicleNumber: 'KA 00 XX 0000'
                    })
                });
                const driverData = await driverRes.json();
                console.log('Driver onboarding response:', driverData);

                if (driverData.success) {
                    driver = driverData.data;
                    updateDriverInfo();
                    showMainScreen();
                } else {
                    alert('Error registering as driver: ' + (driverData.message || 'Unknown error'));
                    console.error('Driver onboarding failed:', driverData);
                }
            } else {
                alert(userData.message || 'Registration failed');
                console.error('User registration failed:', userData);
            }
        } catch (err) {
            console.error('Registration error:', err);
            alert('Error connecting to server: ' + err.message);
        }
        return;
    }

    // Login Flow
    console.log('Attempting login with phone:', phone);
    try {
        const res = await fetch(`${API_URL}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone })
        });
        console.log('Login response status:', res.status);
        const data = await res.json();
        console.log('Login response data:', data);

        if (data.success) {
            token = data.token;
            localStorage.setItem('driverToken', token);

            // Fetch driver profile
            console.log('Fetching driver profile...');
            const driverRes = await fetch(`${API_URL}/drivers/me`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const driverData = await driverRes.json();
            console.log('Driver profile response:', driverData);

            if (driverData.success) {
                driver = driverData.data;
                updateDriverInfo();
                showMainScreen();
            } else {
                alert('Driver profile not found. Please register as a driver.');
                console.error('Driver profile not found:', driverData);
                toggleRegistration();
            }
        } else {
            // User not found - suggest registration
            alert('User not found. Please register.');
            toggleRegistration();
        }
    } catch (err) {
        console.error('Login error:', err);
        alert('Error connecting to server: ' + err.message);
    }
}

function toggleRegistration() {
    const nameGroup = document.getElementById('name-group');
    const authBtn = document.getElementById('auth-btn');
    const footerLink = document.querySelector('.auth-footer a');

    if (nameGroup.style.display === 'none') {
        // Switch to Register
        nameGroup.style.display = 'block';
        authBtn.innerHTML = '<span>Register as Driver</span><i class="fas fa-arrow-right"></i>';
        if (footerLink) {
            footerLink.textContent = 'Login here';
            footerLink.onclick = toggleRegistration;
        }
    } else {
        // Switch to Login
        nameGroup.style.display = 'none';
        authBtn.innerHTML = '<span>Login</span><i class="fas fa-arrow-right"></i>';
        if (footerLink) {
            footerLink.textContent = 'Register here';
            footerLink.onclick = toggleRegistration;
        }
    }
}

function updateDriverInfo() {
    if (driver) {
        document.getElementById('menu-driver-name').textContent = driver.userId?.name || 'Driver';
        document.getElementById('menu-driver-phone').textContent = driver.userId?.phone || '+91 XXXXXXXXXX';
        document.getElementById('menu-driver-rating').textContent = driver.metrics?.avgRating || '5.0';
    }
}

function logout() {
    if (isOnline) {
        alert('Please go offline before logging out');
        return;
    }
    localStorage.removeItem('driverToken');
    token = null;
    driver = null;
    if (socket) socket.disconnect();
    location.reload();
}

// ==================== SOCKET.IO ====================
function initSocket() {
    socket = io('http://localhost:5000');

    socket.on('connect', () => {
        console.log('Connected to socket server');
        if (driver) {
            socket.emit('join', `driver:${driver._id}`);
        }
    });

    socket.on('ride:request', (data) => {
        handleRideRequest(data);
    });

    socket.on('ride:cancelled', (data) => {
        handleRideCancelled(data);
    });
}

// ==================== MENU ====================
function toggleMenu() {
    const menu = document.getElementById('side-menu');
    menu.classList.toggle('active');
}

// ==================== ONLINE/OFFLINE ====================
async function goOnline() {
    try {
        const res = await fetch(`${API_URL}/drivers/status`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                status: 'online',
                lat: 12.9716,
                lng: 77.5946
            })
        });

        const data = await res.json();

        if (data.success) {
            isOnline = true;
            updateOnlineStatus();
            showOnlineSheet();
            startLocationTracking();
            console.log('Driver is now online and listening for real ride requests');
        }
    } catch (err) {
        console.error(err);
        alert('Error going online');
    }
}

async function goOffline() {
    if (currentTrip) {
        alert('Please complete current trip before going offline');
        return;
    }

    try {
        const res = await fetch(`${API_URL}/drivers/status`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                status: 'offline'
            })
        });

        const data = await res.json();

        if (data.success) {
            isOnline = false;
            updateOnlineStatus();
            showOfflineSheet();
            stopLocationTracking();
        }
    } catch (err) {
        console.error(err);
        alert('Error going offline');
    }
}

function updateOnlineStatus() {
    const statusDot = document.querySelector('#status-indicator .status-dot');
    const statusText = document.getElementById('status-text');

    if (isOnline) {
        statusDot.classList.remove('offline');
        statusDot.classList.add('online');
        statusText.textContent = 'Online';
    } else {
        statusDot.classList.remove('online');
        statusDot.classList.add('offline');
        statusText.textContent = 'Offline';
    }
}

function showOfflineSheet() {
    document.getElementById('offline-sheet').style.display = 'block';
    document.getElementById('online-sheet').style.display = 'none';
    document.getElementById('request-sheet').style.display = 'none';
    document.getElementById('trip-sheet').style.display = 'none';
}

function showOnlineSheet() {
    document.getElementById('offline-sheet').style.display = 'none';
    document.getElementById('online-sheet').style.display = 'block';
}

// ==================== LOCATION TRACKING ====================
function startLocationTracking() {
    if (navigator.geolocation) {
        locationInterval = setInterval(() => {
            navigator.geolocation.getCurrentPosition(
                (position) => {
                    if (socket && isOnline) {
                        socket.emit('location:update', {
                            driverId: driver._id,
                            lat: position.coords.latitude,
                            lng: position.coords.longitude,
                            bearing: position.coords.heading || 0,
                            speed: position.coords.speed || 0
                        });
                    }
                },
                (error) => {
                    console.error('Location error:', error);
                }
            );
        }, 3000);
    }
}

function stopLocationTracking() {
    if (locationInterval) {
        clearInterval(locationInterval);
        locationInterval = null;
    }
}

// ==================== STATS ====================
function updateStats() {
    document.getElementById('today-earnings').textContent = todayEarnings;
    document.getElementById('today-trips').textContent = todayTrips;
    document.getElementById('online-hours').textContent = onlineHours + 'h';

    document.getElementById('live-earnings').textContent = todayEarnings;
    document.getElementById('live-trips').textContent = todayTrips;
    document.getElementById('live-hours').textContent = onlineHours + 'h';

    // Update progress
    const target = 500;
    const remaining = Math.max(0, target - todayEarnings);
    const progress = Math.min(100, (todayEarnings / target) * 100);

    document.getElementById('target-remaining').textContent = remaining;
    document.querySelector('.progress-fill').style.width = progress + '%';
}

// ==================== RIDE REQUESTS ====================
function handleRideRequest(data) {
    currentRequest = data;

    document.getElementById('request-fare').textContent = data.fare || '0';
    document.getElementById('request-pickup').textContent = data.pickup?.address || 'Loading...';
    document.getElementById('request-drop').textContent = data.drop?.address || 'Loading...';
    document.getElementById('pickup-distance').textContent = '2.5 km';
    document.getElementById('trip-distance').textContent = '5.2 km';
    document.getElementById('rider-name').textContent = data.rider?.name || 'Rider';
    document.getElementById('rider-rating').textContent = data.rider?.rating || '4.5';

    document.getElementById('online-sheet').style.display = 'none';
    document.getElementById('request-sheet').style.display = 'block';

    // Start countdown timer
    let timeLeft = 8;
    document.getElementById('accept-timer').textContent = timeLeft;

    acceptTimer = setInterval(() => {
        timeLeft--;
        document.getElementById('accept-timer').textContent = timeLeft;

        if (timeLeft <= 0) {
            clearInterval(acceptTimer);
            rejectRequest();
        }
    }, 1000);
}

async function acceptRequest() {
    if (!currentRequest) return;

    clearInterval(acceptTimer);

    try {
        const res = await fetch(`${API_URL}/trips/${currentRequest._id}/accept`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });

        const data = await res.json();

        if (data.success) {
            currentTrip = data.data;
            tripState = 'going_to_pickup';

            // Emit socket event to notify rider
            if (socket) {
                socket.emit('ride:accept', {
                    tripId: currentTrip._id,
                    driverId: driver._id,
                    driver: {
                        name: driver.userId?.name || 'Driver',
                        rating: driver.metrics?.avgRating || 5.0,
                        vehicleModel: driver.vehicleModel,
                        vehicleNumber: driver.vehicleNumber
                    }
                });
            }

            showTripSheet();
        } else {
            alert(data.message);
            showOnlineSheet();
        }
    } catch (err) {
        console.error(err);
        alert('Error accepting request');
        showOnlineSheet();
    }

    currentRequest = null;
}

function rejectRequest() {
    clearInterval(acceptTimer);
    currentRequest = null;
    document.getElementById('request-sheet').style.display = 'none';
    showOnlineSheet();
}

function handleRideCancelled(data) {
    if (currentRequest && currentRequest._id === data.tripId) {
        clearInterval(acceptTimer);
        currentRequest = null;
        document.getElementById('request-sheet').style.display = 'none';
        showOnlineSheet();
    }
}

// ==================== TRIP SHEET ====================
function showTripSheet() {
    document.getElementById('request-sheet').style.display = 'none';
    document.getElementById('trip-sheet').style.display = 'block';

    // Update trip info
    if (currentTrip) {
        // Handle fare - it might be an object {amount: X} or just a number
        const fareValue = typeof currentTrip.fare === 'object' ? currentTrip.fare.amount : currentTrip.fare;
        document.getElementById('trip-fare').textContent = fareValue || '0';
        document.getElementById('trip-pickup').textContent = currentTrip.pickup?.address || 'Loading...';
        document.getElementById('trip-drop').textContent = currentTrip.drop?.address || 'Loading...';

        // Handle rider info - might be populated or just an ID
        const riderName = currentTrip.riderId?.name || currentTrip.rider?.name || 'Rider';
        const riderRating = currentTrip.riderId?.rating || currentTrip.rider?.rating || '4.5';
        document.getElementById('trip-rider-name').textContent = riderName;
        document.getElementById('trip-rider-rating').textContent = riderRating;
        document.getElementById('trip-otp').textContent = currentTrip.otp || '0000';
    }

    updateTripActionButton();
}

function updateTripActionButton() {
    const statusText = document.getElementById('trip-status-text');
    const actionText = document.getElementById('trip-action-text');

    switch (tripState) {
        case 'going_to_pickup':
            statusText.textContent = 'Going to pickup';
            actionText.textContent = 'Arrived at Pickup';
            break;
        case 'waiting_for_rider':
            statusText.textContent = 'Waiting for rider';
            actionText.textContent = 'Start Trip';
            break;
        case 'in_trip':
            statusText.textContent = 'Trip in progress';
            actionText.textContent = 'Complete Trip';
            break;
    }
}

function handleTripAction() {
    switch (tripState) {
        case 'going_to_pickup':
            tripState = 'waiting_for_rider';
            updateTripActionButton();
            break;
        case 'waiting_for_rider':
            tripState = 'in_trip';
            updateTripActionButton();
            document.getElementById('trip-otp-card').style.display = 'none';
            break;
        case 'in_trip':
            completeTrip();
            break;
    }
}

function completeTrip() {
    const fare = currentTrip?.fare?.amount || 100;
    const distance = (Math.random() * 10 + 2).toFixed(1);
    const duration = Math.floor(Math.random() * 30 + 10);

    document.getElementById('complete-fare').textContent = fare;
    document.getElementById('complete-distance').textContent = distance;
    document.getElementById('complete-duration').textContent = duration;

    document.getElementById('trip-sheet').style.display = 'none';
    document.getElementById('complete-sheet').style.display = 'block';

    // Update stats
    todayEarnings += fare;
    todayTrips++;
    updateStats();
}

function finishTrip() {
    currentTrip = null;
    tripState = 'idle';
    document.getElementById('complete-sheet').style.display = 'none';
    showOnlineSheet();
}

async function cancelTrip() {
    if (!confirm('Are you sure you want to cancel this trip?')) {
        return;
    }

    // Cancel trip logic here
    currentTrip = null;
    tripState = 'idle';
    document.getElementById('trip-sheet').style.display = 'none';
    showOnlineSheet();
}

function callRider() {
    alert('Calling rider...');
}

function chatRider() {
    alert('Chat feature coming soon');
}


// ==================== MAP FUNCTIONS ====================
function initDriverMap() {
    if (map) return; // Already initialized

    try {
        // Initialize Leaflet map
        map = L.map('map').setView([12.9716, 77.5946], 13);

        // Add LocationIQ tile layer
        L.tileLayer(`https://{s}-tiles.locationiq.com/v3/streets/r/{z}/{x}/{y}.png?key=${LOCATIONIQ_API_KEY}`, {
            attribution: '© LocationIQ',
            maxZoom: 18,
            subdomains: ['a', 'b', 'c']
        }).addTo(map);

        // Get current location and center map
        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (position) => {
                    const lat = position.coords.latitude;
                    const lng = position.coords.longitude;

                    map.setView([lat, lng], 15);

                    // Add driver marker
                    driverMarker = L.marker([lat, lng], {
                        icon: L.divIcon({
                            className: 'driver-location-marker',
                            html: '<div class="pulse-marker"><i class="fas fa-car"></i></div>',
                            iconSize: [30, 30]
                        })
                    }).addTo(map);
                },
                (error) => {
                    console.error('Error getting location:', error);
                }
            );
        }

        // Fix for map rendering issues
        setTimeout(() => {
            map.invalidateSize();
        }, 200);
    } catch (err) {
        console.error('Map initialization error:', err);
    }
}

function updateDriverMapLocation(lat, lng) {
    if (map && driverMarker) {
        driverMarker.setLatLng([lat, lng]);
        map.setView([lat, lng], map.getZoom());
    }
}
