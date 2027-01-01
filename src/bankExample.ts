export const bankExample = `Consider the following schema for a bank database.

BRANCH(Branch_id, Bank_name, Branch_name, Assets)
ACCOUNT(Acc_no, Branch_id, Account_Type, Account_Balance, Customer_id)
CUSTOMER(Customer_id, Customer_name, Customer_age, Customer_address, Customer_phone)
LOAN(Loan_number, Branch_id, Amount, Customer_id)

Note: Account_Type may be one of: Savings, Recurrent, Fixed Deposit

Write SQL queries to
1. Find customers with at least one account at a “Mangaluru” branch.
2. Find the names of the depositors with the highest account balance.
3. Retrieve the customer name and loan amount for loans of more than 5,00,000.
4. Retrieve the branches with the maximum and minimum assets.
5. Delete all accounts at every branch in a specific city.`
