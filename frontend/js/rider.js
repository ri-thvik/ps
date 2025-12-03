// ==================== CONFIGURATION ====================
const API_URL = 'http://localhost:5000/api';
let socket;
let token = localStorage.getItem('token');
let user = null;
let currentTrip = null;
let selectedVehicleType = null;
let pickupLocation = null;
let dropLocation = null;
let searchType = null; // 'pickup' or 'drop'

// ==================== INITIALIZATION ====================
document.addEventListener('DOMContentLoaded', () => {
    // Hide splash screen after 2 seconds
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

    // Initialize map
    setTimeout(() => {
        if (window.mapFunctions) {
            window.mapFunctions.initMap();
        }
    }, 100);
}

async function verifyToken() {
    try {
        const res = await fetch(`${API_URL}/auth/me`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();

        if (data.success) {
            user = data.data;
            updateUserInfo();
            showMainScreen();
        } else {
            localStorage.removeItem('token');
            showAuthScreen();
        }
    } catch (err) {
        console.error(err);
        localStorage.removeItem('token');
        showAuthScreen();
    }
}

async function handleAuth() {
    const phone = document.getElementById('phone').value;
    const nameInput = document.getElementById('name');
    const nameGroup = document.getElementById('name-group');
    const authBtn = document.getElementById('auth-btn');

    if (!phone || phone.length < 10) {
        alert('Please enter a valid phone number');
        return;
    }

    // Try login first
    try {
        const res = await fetch(`${API_URL}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone })
        });
        const data = await res.json();

        if (data.success) {
            handleLoginSuccess(data);
        } else {
            // Show name field for registration
            nameGroup.style.display = 'block';
            authBtn.innerHTML = '<span>Register</span><i class="fas fa-arrow-right"></i>';
            authBtn.onclick = () => register(phone);
        }
    } catch (err) {
        console.error(err);
        alert('Error connecting to server');
    }
}

async function register(phone) {
    const name = document.getElementById('name').value;

    if (!name) {
        alert('Please enter your name');
        return;
    }

    try {
        const res = await fetch(`${API_URL}/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone, name, role: 'rider' })
        });
        const data = await res.json();

        if (data.success) {
            handleLoginSuccess(data);
        } else {
            alert(data.message);
        }
    } catch (err) {
        console.error(err);
        alert('Error connecting to server');
    }
}

function handleLoginSuccess(data) {
    token = data.token;
    localStorage.setItem('token', token);
    user = { name: document.getElementById('name').value || 'User' };
    updateUserInfo();
    showMainScreen();
}

function updateUserInfo() {
    if (user) {
        document.getElementById('user-name').textContent = user.name;
        document.getElementById('menu-user-name').textContent = user.name;
        document.getElementById('menu-user-phone').textContent = user.phone || '+91 XXXXXXXXXX';
    }
}

function logout() {
    localStorage.removeItem('token');
    token = null;
    user = null;
    if (socket) socket.disconnect();
    location.reload();
}

// ==================== SOCKET.IO ====================
function initSocket() {
    socket = io('http://localhost:5000');

    socket.on('connect', () => {
        console.log('Connected to socket server');
        if (user) {
            socket.emit('join', `rider:${user._id}`);
        }
    });

    socket.on('driver:location', (data) => {
        updateDriverLocation(data);
    });

    socket.on('trip:update', (data) => {
        updateTripStatus(data);
    });

    // Listen for driver assignment
    socket.on('trip:driver_assigned', (data) => {
        console.log('Driver assigned:', data);
        handleDriverAssigned(data);
    });

    // Listen for trip status changes
    socket.on('trip:status_changed', (data) => {
        console.log('Trip status changed:', data);
        updateTripStatus(data);
    });
}

// ==================== MENU ====================
function toggleMenu() {
    const menu = document.getElementById('side-menu');
    menu.classList.toggle('active');
}

// ==================== LOCATION ====================
function getCurrentLocation() {
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            (position) => {
                const lat = position.coords.latitude;
                const lng = position.coords.longitude;

                pickupLocation = { lat, lng, address: 'Current Location' };
                document.getElementById('pickup-input').value = 'Getting address...';

                // Use maps.js reverse geocode if available
                if (window.mapFunctions) {
                    window.mapFunctions.reverseGeocode(lat, lng, 'pickup');
                    window.mapFunctions.addMarker(lat, lng, 'pickup');

                    // Center map on current location
                    if (window.mapFunctions.map) {
                        window.mapFunctions.map.setView([lat, lng], 15);
                    }
                } else {
                    document.getElementById('pickup-input').value = 'Current Location';
                }
            },
            (error) => {
                console.error('Geolocation error:', error);
                alert('Unable to get your location. Please enable location services.');
            },
            {
                enableHighAccuracy: true,
                timeout: 5000,
                maximumAge: 0
            }
        );
    } else {
        alert('Geolocation is not supported by your browser');
    }
}

function openLocationSearch(type) {
    searchType = type;
    document.getElementById('location-search-modal').style.display = 'flex';
    document.getElementById('location-search-input').focus();
}

function closeLocationSearch() {
    document.getElementById('location-search-modal').style.display = 'none';
}

function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

async function searchLocation(event) {
    const query = event.target.value;
    if (query.length < 3) return;

    // Use LocationIQ search
    if (window.mapFunctions) {
        const results = await window.mapFunctions.searchLocationIQ(query);
        displaySearchResults(results);
    }
}

function displaySearchResults(results) {
    const container = document.getElementById('search-results');
    container.innerHTML = `
        <div class="search-result-item" onclick="selectCurrentLocation()">
            <i class="fas fa-location-crosshairs"></i>
            <div class="result-info">
                <h4>Current Location</h4>
                <p>Use my current location</p>
            </div>
        </div>
    `;

    results.forEach((result, index) => {
        container.innerHTML += `
            <div class="search-result-item" onclick="selectSearchResult(${index})" data-lat="${result.lat}" data-lng="${result.lng}">
                <i class="fas fa-map-marker-alt"></i>
                <div class="result-info">
                    <h4>${result.name}</h4>
                    <p>${result.address}</p>
                </div>
            </div>
        `;
    });
}

function selectCurrentLocation() {
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            (position) => {
                const lat = position.coords.latitude;
                const lng = position.coords.longitude;
                const location = { lat, lng, address: 'Current Location' };

                if (searchType === 'pickup') {
                    pickupLocation = location;
                    document.getElementById('pickup-input').value = 'Getting address...';
                    if (window.mapFunctions) {
                        window.mapFunctions.reverseGeocode(lat, lng, 'pickup');
                        window.mapFunctions.addMarker(lat, lng, 'pickup');
                    }
                } else {
                    dropLocation = location;
                    document.getElementById('drop-input').value = 'Getting address...';
                    if (window.mapFunctions) {
                        window.mapFunctions.reverseGeocode(lat, lng, 'drop');
                        window.mapFunctions.addMarker(lat, lng, 'drop');
                    }
                }

                closeLocationSearch();
                checkIfReadyToShowVehicles();

                // Draw route if both locations are set
                if (pickupLocation && dropLocation && window.mapFunctions) {
                    window.mapFunctions.drawRoute(pickupLocation, dropLocation);
                }
            },
            (error) => {
                console.error('Geolocation error:', error);
                alert('Unable to get your location');
            }
        );
    } else {
        alert('Geolocation not supported');
    }
}

function selectSearchResult(index) {
    const container = document.getElementById('search-results');
    const resultElements = container.querySelectorAll('.search-result-item');
    const resultElement = resultElements[index + 1]; // +1 because first is "Current Location"

    if (!resultElement) return;

    const name = resultElement.querySelector('h4').textContent;
    const address = resultElement.querySelector('p').textContent;
    const lat = parseFloat(resultElement.dataset.lat);
    const lng = parseFloat(resultElement.dataset.lng);

    const location = { lat, lng, address };

    if (searchType === 'pickup') {
        pickupLocation = location;
        document.getElementById('pickup-input').value = name;
        if (window.mapFunctions) {
            window.mapFunctions.addMarker(lat, lng, 'pickup');
        }
    } else {
        dropLocation = location;
        document.getElementById('drop-input').value = name;
        if (window.mapFunctions) {
            window.mapFunctions.addMarker(lat, lng, 'drop');
        }
    }

    closeLocationSearch();
    checkIfReadyToShowVehicles();

    // Draw route if both locations are set
    if (pickupLocation && dropLocation && window.mapFunctions) {
        window.mapFunctions.drawRoute(pickupLocation, dropLocation);
    }
}

function clearLocation(type) {
    if (type === 'pickup') {
        pickupLocation = null;
        document.getElementById('pickup-input').value = '';
    } else {
        dropLocation = null;
        document.getElementById('drop-input').value = '';
    }
    hideVehicleSheet();
}

function selectSavedPlace(type) {
    alert(`Saved place feature coming soon: ${type}`);
}

function checkIfReadyToShowVehicles() {
    if (pickupLocation && dropLocation) {
        showVehicleSheet();
    }
}

// ==================== VEHICLE SELECTION ====================
function showVehicleSheet() {
    document.getElementById('location-sheet').style.display = 'none';
    document.getElementById('vehicle-sheet').style.display = 'block';

    // Fares are already calculated by maps.js drawRoute function
    // If not, use default calculation
    if (!document.querySelector('[data-type="bike"] .price-amount').textContent ||
        document.querySelector('[data-type="bike"] .price-amount').textContent === '45') {
        const distance = Math.random() * 10 + 2; // 2-12 km
        document.querySelector('[data-type="bike"] .price-amount').textContent = Math.round(distance * 8);
        document.querySelector('[data-type="auto"] .price-amount').textContent = Math.round(distance * 12);
        document.querySelector('[data-type="car"] .price-amount').textContent = Math.round(distance * 18);
    }
}

function hideVehicleSheet() {
    document.getElementById('vehicle-sheet').style.display = 'none';
    document.getElementById('location-sheet').style.display = 'block';
}

function selectVehicle(type) {
    // Remove previous selection
    document.querySelectorAll('.vehicle-option').forEach(opt => {
        opt.classList.remove('selected');
    });

    // Add selection
    document.querySelector(`[data-type="${type}"]`).classList.add('selected');
    selectedVehicleType = type;
}

// ==================== BOOKING ====================
async function confirmBooking() {
    if (!selectedVehicleType) {
        alert('Please select a vehicle type');
        return;
    }

    const fareAmount = document.querySelector(`[data-type="${selectedVehicleType}"] .price-amount`).textContent;

    try {
        const res = await fetch(`${API_URL}/trips`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                vehicleType: selectedVehicleType,
                pickup: {
                    address: pickupLocation.address,
                    lat: pickupLocation.lat,
                    lng: pickupLocation.lng
                },
                drop: {
                    address: dropLocation.address,
                    lat: dropLocation.lat,
                    lng: dropLocation.lng
                },
                fare: parseInt(fareAmount)
            })
        });

        const data = await res.json();

        if (data.success) {
            currentTrip = data.data;
            showSearchingSheet();

            // Emit socket event to find drivers
            if (socket) {
                socket.emit('ride:request', {
                    tripId: currentTrip._id,
                    pickup: {
                        lat: pickupLocation.lat,
                        lng: pickupLocation.lng,
                        address: pickupLocation.address
                    },
                    drop: {
                        lat: dropLocation.lat,
                        lng: dropLocation.lng,
                        address: dropLocation.address
                    },
                    fare: parseInt(fareAmount),
                    rider: {
                        name: user.name,
                        rating: 4.5 // Mock rating
                    }
                });
            }

            // Listen for driver assignment
            socket.on('trip:driver_assigned', (update) => {
                console.log('Driver assigned event received:', update);
                handleDriverAssigned(update);
            });

        } else {
            alert(data.message);
        }
    } catch (err) {
        console.error(err);
        alert('Error creating trip');
    }
}

function showSearchingSheet() {
    document.getElementById('vehicle-sheet').style.display = 'none';
    document.getElementById('searching-sheet').style.display = 'block';
}

function cancelSearch() {
    document.getElementById('searching-sheet').style.display = 'none';
    document.getElementById('vehicle-sheet').style.display = 'block';
}

function handleDriverAssigned(data) {
    console.log('Handling driver assignment:', data);

    // Update UI with driver information
    document.getElementById('driver-name').textContent = data.driver?.name || 'Driver';
    document.getElementById('driver-rating').textContent = data.driver?.rating || '5.0';
    document.getElementById('vehicle-model').textContent = data.driver?.vehicleModel || 'Vehicle';
    document.getElementById('vehicle-number').textContent = data.driver?.vehicleNumber || 'N/A';
    document.getElementById('driver-eta').textContent = '3 mins';
    document.getElementById('trip-otp').textContent = data.otp || '0000';

    // Show driver sheet
    document.getElementById('searching-sheet').style.display = 'none';
    document.getElementById('driver-sheet').style.display = 'block';
    document.getElementById('otp-section').style.display = 'block';

    // Add driver marker on map if available
    if (window.mapFunctions && data.driver?.location) {
        window.mapFunctions.addMarker(
            data.driver.location.lat,
            data.driver.location.lng,
            'driver'
        );
    }
}

function updateDriverLocation(data) {
    // Update driver location on map
    console.log('Driver location updated:', data);
    if (window.mapFunctions && data.lat && data.lng) {
        window.mapFunctions.updateDriverMarker(data.lat, data.lng);
    }
}

function updateTripStatus(data) {
    // Update trip status
    console.log('Trip status updated:', data);
    document.getElementById('trip-status-text').textContent = data.status;
}

function callDriver() {
    alert('Calling driver...');
}

function chatDriver() {
    alert('Chat feature coming soon');
}

function cancelTrip() {
    if (confirm('Are you sure you want to cancel this trip?')) {
        // Cancel trip logic
        document.getElementById('driver-sheet').style.display = 'none';
        document.getElementById('location-sheet').style.display = 'block';
        currentTrip = null;
    }
}

// ==================== UTILITIES ====================
function showNotification(message, type = 'info') {
    // Simple notification (can be enhanced)
    alert(message);
}
