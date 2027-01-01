export const examples = [
  ["Customer spending", `SELECT customer,
       SUM(amount) AS total_spent
FROM orders
WHERE status = 'Paid'
GROUP BY customer
HAVING SUM(amount) > 200
ORDER BY total_spent DESC;`],
  ["Filter and sort", `SELECT customer, amount
FROM orders
WHERE amount >= 150
ORDER BY amount DESC
LIMIT 3;`],
  ["Join two tables", `SELECT c.name, c.city, o.amount
FROM customers AS c
JOIN orders AS o
  ON c.name = o.customer
WHERE o.status = 'Paid'
ORDER BY o.amount DESC;`],
  ["Unique cities", `SELECT DISTINCT city
FROM customers
ORDER BY city;`],
  ["Above-average products", `SELECT product, price
FROM products
WHERE price > (
  SELECT AVG(price) FROM products
)
ORDER BY price DESC;`],
  ["Common table expression", `WITH paid AS (
  SELECT * FROM orders
  WHERE status = 'Paid'
)
SELECT customer, COUNT(*) AS purchases
FROM paid
GROUP BY customer
ORDER BY purchases DESC;`],
  ["Rank orders", `SELECT customer, amount,
       RANK() OVER (
         ORDER BY amount DESC
       ) AS position
FROM orders
WHERE status = 'Paid'
ORDER BY position;`],
]
export const seed = `
CREATE TABLE orders (id INTEGER PRIMARY KEY, customer TEXT, amount INTEGER, status TEXT);
INSERT INTO orders VALUES
  (1,'Alice',250,'Paid'),(2,'Bob',120,'Pending'),(3,'Carol',340,'Paid'),
  (4,'Alice',80,'Refunded'),(5,'Dave',175,'Paid'),(6,'Bob',210,'Paid'),
  (7,'Eve',95,'Pending'),(8,'Carol',130,'Paid');
CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT, city TEXT);
INSERT INTO customers VALUES (1,'Alice','New York'),(2,'Bob','London'),(3,'Carol','Paris'),
 (4,'Dave','London'),(5,'Eve','Berlin'),(6,'Frank','Paris');
CREATE TABLE products (id INTEGER PRIMARY KEY, product TEXT, category TEXT, price INTEGER);
INSERT INTO products VALUES (1,'Headphones','Audio',120),(2,'Speaker','Audio',95),
(3,'Keyboard','Accessories',80),(4,'Monitor','Displays',340),(5,'Webcam','Accessories',65);`
