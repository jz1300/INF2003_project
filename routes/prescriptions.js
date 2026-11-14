// Import the Express library so we can use its router features to handle HTTP requests
const express = require('express');

// Create an Express router object to group our pharmacy-related endpoints together
const router = express.Router();

// Import the database connection pool configuration so we can talk to PostgreSQL
const pool = require('../db'); // Adjust path to where your pg pool is initialized

// Define a POST route to handle creating a new prescription order
router.post('/', async (req, res) => {
    try {
        // Extract the patient's NRIC from the incoming JSON request body sent by the client
        const { nric } = req.body;

        // Extract the doctor's ID from the incoming JSON request body
        const { doctor_id } = req.body;

        // Extract the medication name from the incoming JSON request body
        const { medication } = req.body;

        // Extract the cost of the medication from the incoming JSON request body
        const { cost } = req.body;

        // TODO: Write your raw SQL INSERT query here using parameterized placeholders ($1, $2, etc.)
        // Hint: It should insert into your Prescriptions table and use RETURNING to get the created row back
        const query = `INSERT INTO prescriptions (nric, doctor_id, medication, cost) VALUES ($1, $2, $3, $4)`;

        // Create an array mapping variables safely to your SQL placeholders to prevent SQL injection
        const values = [nric, doctor_id, medication, cost];

        // Execute the SQL query asynchronously against your PostgreSQL database pool
        const result = await pool.query(query, values);

        // Send a success HTTP 201 Created response back, returning the newly inserted record data
        res.status(201).json({
            message: "Prescription successfully added",
            data: result.rows[0]
        });

    } catch (err) {
        // Catch any errors that happen during database execution and print them to your terminal
        console.error(err.message);

        // Send an HTTP 500 Internal Server Error response back to the client if something fails
        res.status(500).json({ error: "Server error while processing prescription" });
    }
});

// Define a GET route with a dynamic URL parameter (:nric) to pull a specific patient's prescription history
router.get('/patient/:nric', async (req, res) => {
    try {
        // Capture the NRIC string passed directly inside the URL path
        const patientNric = req.params.nric;

        // TODO: Write your raw SQL SELECT query here to find prescriptions matching this patient's NRIC
        const query = `SELECT * FROM prescriptions WHERE nric = $1`;

        // Create an array containing the NRIC value for your query parameter placeholder ($1)
        const values = [patientNric];

        // Execute the SELECT query asynchronously against the database pool
        const result = await pool.query(query, values);

        // Send an HTTP 200 OK status response containing the array of prescription rows found
        res.status(200).json(result.rows);

    } catch (err) {
        // Catch any runtime or syntax errors during the query execution
        console.error(err.message);

        // Send an HTTP 500 Internal Server Error response back if the query fails
        res.status(500).json({ error: "Server error while retrieving prescriptions" });
    }
});

// Export this router module so it can be mounted and used by your main application server file
module.exports = router;