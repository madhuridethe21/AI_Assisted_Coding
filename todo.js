//todo app to add , remove and list functions
const todoList = [];

function addTodo(todo) {
  todoList.push(todo);
  console.log(`Added todo: ${todo}`);
}

function removeTodo(todo) {
  const index = todoList.indexOf(todo);
  if (index > -1) {
    todoList.splice(index, 1);
    console.log(`Removed todo: ${todo}`);
  } else {
    console.log(`Todo not found: ${todo}`);
  }
}

function listTodos() {
    console.log('Todo List:');
    todoList.forEach((todo, index) => {
        console.log(`${index + 1}. ${todo}`);
    });
}   

