from flask import Flask, render_template, request, jsonify
import google.generativeai as genai
import os
from flask_sqlalchemy import SQLAlchemy
from datetime import datetime
import traceback

app = Flask(__name__)

# CONFIGURATION
# API KEY
os.environ["GEMINI_API_KEY"] = "api123"
genai.configure(api_key=os.environ["GEMINI_API_KEY"])
model = genai.GenerativeModel('gemini-2.5-flash')


# DATABASE CONFIG
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///chat.db'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
db = SQLAlchemy(app)

# DATABASE MODELS
class Conversation(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(100), default="New Chat")
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    messages = db.relationship('Message', backref='conversation', lazy=True, cascade='all, delete-orphan')

class Message(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    conversation_id = db.Column(db.Integer, db.ForeignKey('conversation.id'), nullable=False)
    role = db.Column(db.String(10), nullable=False) 
    content = db.Column(db.Text, nullable=False)
    timestamp = db.Column(db.DateTime, default=datetime.utcnow)

# Create DB if not exists
with app.app_context():
    db.create_all()

# ROUTES

@app.route('/')
def home():
    return render_template('index.html')

@app.route('/new_chat', methods=['POST'])
def create_chat():
    try:
        new_chat = Conversation(title="New Conversation")
        db.session.add(new_chat)
        db.session.commit()
        return jsonify({"chat_id": new_chat.id, "title": new_chat.title})
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

@app.route('/get_chats', methods=['GET'])
def get_chats():
    try:
        chats = Conversation.query.order_by(Conversation.created_at.desc()).all()
        return jsonify([{"id": c.id, "title": c.title} for c in chats])
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

@app.route('/load_chat/<int:chat_id>', methods=['GET'])
def load_chat(chat_id):
    try:
        messages = Message.query.filter_by(conversation_id=chat_id).order_by(Message.timestamp).all()
        return jsonify([{"role": m.role, "content": m.content} for m in messages])
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

@app.route('/delete_chat/<int:chat_id>', methods=['DELETE'])
def delete_chat(chat_id):
    try:
        chat = db.session.get(Conversation, chat_id)
        if chat:
            db.session.delete(chat)
            db.session.commit()
            return jsonify({"success": True})
        return jsonify({"error": "Chat not found"}), 404
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

@app.route('/send_message', methods=['POST'])
def send_message():
    try:
        data = request.json
        chat_id = data.get('chat_id')
        user_text = data.get('message')

        if not chat_id or not user_text:
            return jsonify({"error": "Missing chat_id or message"}), 400

        # Verify chat exists
        chat = db.session.get(Conversation, chat_id)
        if not chat:
            return jsonify({"error": "Chat not found"}), 404

        # Save User Message
        user_msg = Message(conversation_id=chat_id, role='user', content=user_text)
        db.session.add(user_msg)
        db.session.commit()

        # Get History (excluding the message we just added)
        db_messages = Message.query.filter_by(conversation_id=chat_id).order_by(Message.timestamp).all()
        
        history_for_gemini = []
        for msg in db_messages:
            if msg.id == user_msg.id:
                continue
            role = 'user' if msg.role == 'user' else 'model'
            history_for_gemini.append({'role': role, 'parts': [msg.content]})

        # Call Gemini
        chat_session = model.start_chat(history=history_for_gemini)
        response = chat_session.send_message(user_text)
        bot_reply = response.text

        # Save Bot Reply
        bot_msg = Message(conversation_id=chat_id, role='model', content=bot_reply)
        db.session.add(bot_msg)
        db.session.commit()

        # Update Title if it's still default
        if chat.title == "New Conversation":
            chat.title = (user_text[:30] + '...') if len(user_text) > 30 else user_text
            db.session.commit()

        return jsonify({"reply": bot_reply, "updated_title": chat.title})

    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

if __name__ == '__main__':
    app.run(debug=True)